export interface GLBImage {
	bytes: Uint8Array;
	type: string;
}

export interface GLBMaterial {
	name: string;
	/** Linear RGB and how solid it is */
	color: number[];
	/** Not all of it can be seen as solid: glass */
	isBlended: boolean;
	/** Cut out where the picture is less solid than this */
	cutoff?: number;
	roughness: number;
	metalness: number;
	isTwoSided?: boolean;
	normal?: GLBImage;
	/** Occlusion, roughness and metalness in R, G and B */
	surface?: GLBImage;
	/** Or those two are files beside the model, like `imageURI` */
	normalURI?: string;
	surfaceURI?: string;
}

export interface GLBPart {
	/** Of its material */
	name?: string;
	/** Of the node it hangs on: for what moves by itself */
	node?: string;
	/** Where that node sits in the model */
	pivot?: number[];
	/** And how much that node makes it larger, along its own left, up and forward */
	stretch?: number[];
	/** Where this part's triangles are in `indices` */
	start: number;
	count: number;
	/** The picture of its material, if it has one */
	image?: GLBImage;
	/** Or the picture is a file beside the model: its path from there */
	imageURI?: string;
	/** How the file lays the picture (`KHR_texture_transform`): moved by u and v, repeated so many times across and down */
	uvTransform?: number[];
	/** The file wants its picture unsmoothed */
	isNearest?: boolean;
	material: GLBMaterial;
}

export interface GLBGeometry {
	uv: Float32Array;
	/** The second pair, for models which keep something else in it */
	uv1?: Float32Array;
	parts: GLBPart[];
	position: Float32Array;
	normal: Float32Array;
	/** Linear RGB, one color per vertex */
	color: Float32Array;
	indices: Uint32Array;
	/** 1 for vertices of nodes called `tint…`: the game decides their color */
	tint: Uint8Array;
	/** Mounts written in the file (`extras.sockets` of a node), by name: points in the model's metres (#525) */
	sockets?: Record<string, number[][]>;
	/** How far its doors go (`extras.slide` of a node), by the name of their node: out, then along, in metres (#1327) */
	slides?: Record<string, number[][]>;
}

const JSONHeaderOffset = 12;
const ChunkHeaderSize = 8;
const Nearest = 9728;
const ComponentCounts: Record<string, number> = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};

const readComponent: Record<number, {size: number; max: number; read: (view: DataView, offset: number) => number}> = {
	5120: {size: 1, max: 127, read: (v, o) => v.getInt8(o)},
	5121: {size: 1, max: 255, read: (v, o) => v.getUint8(o)},
	5122: {size: 2, max: 32767, read: (v, o) => v.getInt16(o, true)},
	5123: {size: 2, max: 65535, read: (v, o) => v.getUint16(o, true)},
	5125: {size: 4, max: 1, read: (v, o) => v.getUint32(o, true)},
	5126: {size: 4, max: 1, read: (v, o) => v.getFloat32(o, true)}
};

function getNodeMatrix(node: any): number[] {
	if (node.matrix) {
		return node.matrix;
	}

	const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
	const [sx, sy, sz] = node.scale ?? [1, 1, 1];
	const [tx, ty, tz] = node.translation ?? [0, 0, 0];

	return [
		(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
		2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
		2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
		tx, ty, tz, 1
	];
}

function multiply(a: number[], b: number[]): number[] {
	const out: number[] = [];

	for (let column = 0; column < 4; column++) {
		for (let row = 0; row < 4; row++) {
			let sum = 0;

			for (let i = 0; i < 4; i++) {
				sum += a[i * 4 + row] * b[column * 4 + i];
			}

			out.push(sum);
		}
	}

	return out;
}

/** Merges all meshes of a binary glTF file. Colors come from its materials and vertices, pictures are listed per part */
export default function parseGLB(buffer: ArrayBuffer): GLBGeometry {
	const view = new DataView(buffer);

	if (view.byteLength < JSONHeaderOffset + ChunkHeaderSize || view.getUint32(0, true) !== 0x46546C67) {
		throw new Error('Not a binary glTF file');
	}

	const jsonStart = JSONHeaderOffset + ChunkHeaderSize;
	const jsonLength = view.getUint32(JSONHeaderOffset, true);
	const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, jsonStart, jsonLength)));
	const binaryStart = jsonStart + jsonLength + ChunkHeaderSize;

	const readAccessor = (index: number): {values: Float64Array; size: number} => {
		const accessor = gltf.accessors[index];
		const bufferView = gltf.bufferViews[accessor.bufferView];
		const component = readComponent[accessor.componentType];
		const size = ComponentCounts[accessor.type];
		const stride = bufferView.byteStride ?? component.size * size;
		const start = binaryStart + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
		const divider = accessor.normalized ? component.max : 1;
		const values = new Float64Array(accessor.count * size);

		for (let i = 0; i < accessor.count; i++) {
			for (let j = 0; j < size; j++) {
				values[i * size + j] = component.read(view, start + i * stride + j * component.size) / divider;
			}
		}

		return {values, size};
	};

	const position: number[] = [];
	const normal: number[] = [];
	const color: number[] = [];
	const indices: number[] = [];
	const tint: number[] = [];
	const uv: number[] = [];
	const uv1: number[] = [];
	const parts: GLBPart[] = [];

	const readPicture = (map: any): any => {
		const texture = gltf.textures?.[map?.index];
		return gltf.images?.[texture?.extensions?.EXT_texture_webp?.source ?? texture?.source];
	};

	const readImage = (image: any): GLBImage => {
		if (image?.bufferView === undefined) {
			return undefined;
		}

		const {byteOffset = 0, byteLength} = gltf.bufferViews[image.bufferView];

		return {bytes: new Uint8Array(buffer, binaryStart + byteOffset, byteLength), type: image.mimeType};
	};

	const materials: GLBMaterial[] = [undefined, ...gltf.materials ?? []].map((material: any) => {
		const look = material?.pbrMetallicRoughness ?? {};

		return {
			name: material?.name ?? '',
			color: look.baseColorFactor ?? [1, 1, 1, 1],
			isBlended: material?.alphaMode === 'BLEND',
			cutoff: material?.alphaMode === 'MASK' ? material.alphaCutoff ?? 0.5 : undefined,
			roughness: look.roughnessFactor ?? 1,
			metalness: look.metallicFactor ?? 1,
			isTwoSided: material?.doubleSided || undefined,
			normal: readImage(readPicture(material?.normalTexture)),
			surface: readImage(readPicture(look.metallicRoughnessTexture)),
			normalURI: readPicture(material?.normalTexture)?.uri,
			surfaceURI: readPicture(look.metallicRoughnessTexture)?.uri
		};
	});

	const addPrimitive = (primitive: any, m: number[], isTinted: boolean, node: string): void => {
		const positions = readAccessor(primitive.attributes.POSITION).values;
		const normals = readAccessor(primitive.attributes.NORMAL).values;
		const colors = primitive.attributes.COLOR_0 !== undefined ? readAccessor(primitive.attributes.COLOR_0) : null;
		const base: number[] =
			gltf.materials?.[primitive.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
		const vertexCount = positions.length / 3;
		const firstVertex = position.length / 3;

		const uvs = primitive.attributes.TEXCOORD_0 !== undefined ?
			readAccessor(primitive.attributes.TEXCOORD_0).values : null;

		if (primitive.attributes.TEXCOORD_1 !== undefined) {
			for (const value of readAccessor(primitive.attributes.TEXCOORD_1).values) {
				uv1.push(value);
			}
		}

		for (let i = 0; i < vertexCount; i++) {
			uv.push(uvs ? uvs[i * 2] : 0, uvs ? uvs[i * 2 + 1] : 0);

			const [x, y, z] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
			const [nx, ny, nz] = [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]];
			const [a, b, c] = [
				m[0] * nx + m[4] * ny + m[8] * nz, m[1] * nx + m[5] * ny + m[9] * nz, m[2] * nx + m[6] * ny + m[10] * nz
			];
			const length = Math.sqrt(a * a + b * b + c * c) || 1;

			tint.push(isTinted ? 1 : 0);
			normal.push(a / length, b / length, c / length);

			for (let k = 0; k < 3; k++) {
				position.push(m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
				color.push(base[k] * (colors ? colors.values[i * colors.size + k] : 1));
			}
		}

		const primitiveIndices = primitive.indices !== undefined ?
			readAccessor(primitive.indices).values : Array.from({length: vertexCount}, (_, i) => i);
		const map = gltf.materials?.[primitive.material]?.pbrMetallicRoughness?.baseColorTexture;
		const laid = map?.extensions?.KHR_texture_transform;

		parts.push({node, pivot: [m[12], m[13], m[14]], stretch: [0, 4, 8].map(k => Math.hypot(m[k], m[k + 1], m[k + 2])),
			name: gltf.materials?.[primitive.material]?.name, material: materials[(primitive.material ?? -1) + 1],
			start: indices.length, count: primitiveIndices.length,
			image: readImage(readPicture(gltf.materials?.[primitive.material]?.pbrMetallicRoughness?.baseColorTexture)),
			imageURI: readPicture(gltf.materials?.[primitive.material]?.pbrMetallicRoughness?.baseColorTexture)?.uri,
			uvTransform: laid && [...laid.offset ?? [0, 0], ...laid.scale ?? [1, 1]],
			isNearest: gltf.samplers?.[gltf.textures?.[map?.index]?.sampler]?.magFilter === Nearest || undefined});

		for (const index of primitiveIndices) {
			indices.push(firstVertex + index);
		}
	};

	const visit = (nodeIndex: number, parentMatrix: number[]): void => {
		const node = gltf.nodes[nodeIndex];
		const matrix = multiply(parentMatrix, getNodeMatrix(node));

		if (node.mesh !== undefined) {
			for (const primitive of gltf.meshes[node.mesh].primitives) {
				addPrimitive(primitive, matrix, (node.name ?? '').startsWith('tint'), node.name);
			}
		}

		for (const child of node.children ?? []) {
			visit(child, matrix);
		}
	};

	const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

	for (const node of gltf.scenes[gltf.scene ?? 0].nodes) {
		visit(node, identity);
	}

	return {
		position: new Float32Array(position),
		normal: new Float32Array(normal),
		color: new Float32Array(color),
		indices: new Uint32Array(indices),
		uv: new Float32Array(uv),
		uv1: uv1.length === uv.length ? new Float32Array(uv1) : undefined,
		parts,
		tint: new Uint8Array(tint),
		sockets: Object.assign({}, ...(gltf.nodes ?? []).map((node: any) => node.extras?.sockets)),
		slides: Object.assign({}, ...(gltf.nodes ?? []).map((node: any) => node.extras?.slide))
	};
}
