import '../../../../partmoor/random.js';

/**
 * A person of the library's own making (meshmoor tools/people): one skinned GLB with the same body three times, near, middle and far,
 * 15 bones named like `people_moves.glb`, and three pictures: colour with holes for the hair, normals, occlusion and roughness.
 * 自己寫 skinned GLB：partmoor 的 people 只生人，不讀模型
 */
export interface Person {
	/** Near, middle, far */
	levels: PartmoorPerson['mesh'][];
	bones: PartmoorPerson['bones'];
	/** Colour, normals, occlusion/roughness: files as they are, not yet opened */
	pictures: Blob[];
	/** Which points of each level are which thing (jeans, tee, hair, …): from, to */
	parts: Record<string, [number, number]>[];
	/** Metres */
	height: number;
	/** Other colours for clothes: times the colour they have, linear */
	dyes: Record<string, number[][]>;
}

const Sizes: Record<string, number> = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};
const Kinds: Record<number, [number, number, (view: DataView, offset: number) => number]> = {
	5120: [1, 127, (v, o): number => v.getInt8(o)],
	5121: [1, 255, (v, o): number => v.getUint8(o)],
	5123: [2, 65535, (v, o): number => v.getUint16(o, true)],
	5125: [4, 1, (v, o): number => v.getUint32(o, true)],
	5126: [4, 1, (v, o): number => v.getFloat32(o, true)]
};

export default function readPerson(buffer: ArrayBuffer): Person {
	const view = new DataView(buffer);
	const jsonLength = view.getUint32(12, true);
	const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
	const binary = 20 + jsonLength + 8;

	/** @param keep how many of the numbers of each point are wanted */
	const read = <T extends Float32Array | Uint8Array | Uint32Array>(index: number, Type: new (n: number) => T, keep?: number): T => {
		const {bufferView, byteOffset = 0, componentType, count, type, normalized} = gltf.accessors[index];
		const {byteOffset: start = 0, byteStride} = gltf.bufferViews[bufferView];
		const [bytes, max, get] = Kinds[componentType];
		const size = Sizes[type];
		const stride = byteStride ?? bytes * size;
		const wanted = keep ?? size;
		const out = new Type(count * wanted);
		// whole numbers stay as they are where whole numbers are wanted
		const divider = normalized && out instanceof Float32Array ? max : 1;

		for (let i = 0; i < count; i++) {
			for (let k = 0; k < wanted; k++) {
				out[i * wanted + k] = get(view, binary + start + byteOffset + i * stride + k * bytes) / divider;
			}
		}

		return out;
	};

	const levels = gltf.meshes.map(({primitives: [{attributes, indices}]}: any) => ({
		position: read(attributes.POSITION, Float32Array),
		normal: read(attributes.NORMAL, Float32Array),
		uv: read(attributes.TEXCOORD_0, Float32Array),
		color: read(attributes.COLOR_0, Float32Array, 3),
		joints: read(attributes.JOINTS_0, Uint8Array),
		weights: read(attributes.WEIGHTS_0, Uint8Array),
		indices: read(indices, Uint32Array)
	}));
	const joints: number[] = gltf.skins[0].joints;
	const bones: PartmoorPerson['bones'] = [];

	joints.forEach((node, i) => {
		const {name, translation} = gltf.nodes[node];
		const parent = joints.findIndex(other => gltf.nodes[other].children?.includes(node));

		if (parent >= i) {
			throw new Error(`Bone ${name}: parents come first`);
		}

		const from = parent < 0 ? [0, 0, 0] : bones[parent].at;
		bones.push({name, parent, position: translation, at: translation.map((x: number, k: number) => x + from[k])});
	});

	return {
		levels,
		bones,
		pictures: gltf.images.map(({bufferView, mimeType}: any) => {
			const {byteOffset = 0, byteLength} = gltf.bufferViews[bufferView];

			return new Blob([new Uint8Array(buffer, binary + byteOffset, byteLength)], {type: mimeType});
		}),
		parts: gltf.meshes.map((mesh: any) => mesh.extras?.parts ?? {}),
		height: gltf.extras?.height ?? 1.7,
		dyes: gltf.extras?.dyes ?? {}
	};
}

/** The colours of every level with the clothes dyed: the same number always gives the same clothes */
export function dye({levels, parts, dyes}: Person, seed: number): Float32Array[] {
	const random = Partmoor.createRandom(`dye ${seed}`);
	const picks = Object.entries(dyes).map(([name, colors]) => [name, random.pick(colors)] as const);

	return levels.map(({color}, level) => {
		const out = color.slice();

		for (const [name, factor] of picks) {
			const [from, to] = parts[level][name] ?? [0, 0];

			for (let i = from * 3; i < to * 3; i++) {
				out[i] *= factor[i % 3];
			}
		}

		return out;
	});
}
