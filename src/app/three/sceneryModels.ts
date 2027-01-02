import * as THREE from 'three/webgpu';
import {attribute, renderGroup, texture, uniform, uv} from 'three/tsl';
import parseGLB from "~/app/objects/models/parseGLB";
import type {GLBGeometry, GLBImage, GLBPart} from "~/app/objects/models/parseGLB";

// Models of the island (#1033, #1194) as meshes, one for each material

/** What lights itself a little (`glow…`): this share of its color */
const Glow = 0.35;
/** And so much more of it at night */
const NightGlow = 1.1;
/** What is switched on whenever it is there (`neon…`): a sign, a screen */
const Neon = 0.85;

/** 1 when the lanterns of the island burn, 0 by day (#1194). town.ts sets it */
export const lanternLight = uniform(0).setGroup(renderGroup);

export async function toTexture(image: GLBImage): Promise<any> {
	const bitmap = await createImageBitmap(new Blob([image.bytes as BlobPart], {type: image.type}));
	const map = new THREE.Texture(bitmap);

	map.colorSpace = THREE.SRGBColorSpace;
	map.wrapS = map.wrapT = THREE.RepeatWrapping;
	map.flipY = false;
	map.generateMipmaps = true;
	map.minFilter = THREE.LinearMipmapLinearFilter;
	map.anisotropy = 4;
	map.needsUpdate = true;
	return map;
}

/** A file of this site: `folder` in src/resources/reserved */
export async function fetchReserved(folder: string, file: string): Promise<ArrayBuffer> {
	const response = await fetch(`./reserved/${folder}/${file}`);

	if (!response.ok) {
		throw new Error(`${file}: ${response.status}`);
	}

	return response.arrayBuffer();
}

/**
 * The parts without a picture as one: their colors are in the vertices already, and what is left is how rough they are. One draw
 * instead of up to seven for a flower pot
 */
export function joinPlain(glb: GLBGeometry): GLBGeometry {
	const isPlain = ({image, material}: GLBPart): boolean => !image && material.cutoff === undefined;
	const plain = glb.parts.filter(isPlain);

	if (plain.length < 2) {
		return glb;
	}

	const first = glb.indices.length;
	const count = plain.reduce((sum, part) => sum + part.count, 0);
	const indices = new Uint32Array(first + count);
	let at = first;

	indices.set(glb.indices);

	for (const {start, count: length} of plain) {
		indices.set(glb.indices.subarray(start, start + length), at);
		at += length;
	}

	const mean = (key: 'roughness' | 'metalness'): number => plain.reduce((sum, {material, count: n}) => sum + material[key] * n, 0) / count;

	return {...glb, indices, parts: [
		...glb.parts.filter(part => !isPlain(part)),
		{...plain[0], start: first, count, material: {...plain[0].material, roughness: mean('roughness'), metalness: mean('metalness')}}
	]};
}

/** Where a thing stands: x, y, z, turn, scale and, if they are others, the scale of its width and of its depth */
export interface Placed {
	glb: GLBGeometry;
	places: number[][];
}

/** Parts alike are those which can be drawn with one material */
function getLook({image, material, isNearest}: GLBPart, pictures: Map<Uint8Array, string>): string {
	if (image && !pictures.has(image.bytes)) {
		// the same picture in two files is one picture
		const same = [...pictures.keys()].find(bytes => bytes.length === image.bytes.length && bytes.every((byte, i) => byte === image.bytes[i]));

		pictures.set(image.bytes, same ? pictures.get(same) : `${pictures.size}`);
	}

	return image ?
		[pictures.get(image.bytes), material.roughness, material.metalness, material.cutoff, material.isBlended && material.color[3], isNearest].join() :
		`${material.cutoff}`;
}

/**
 * Things which never move, as one model: one part for each picture, however many files it came from. For what is as big as a
 * house: drawn one kind after the other, a street of shops is a hundred draws
 */
export function mergePlaced(things: Placed[]): GLBGeometry {
	const position: number[] = [];
	const normal: number[] = [];
	const color: number[] = [];
	const uv: number[] = [];
	const looks: Map<string, {part: GLBPart; indices: number[]}> = new Map();
	const pictures: Map<Uint8Array, string> = new Map();

	for (const {glb, places} of things) {
		// only the corners its triangles use: parts left out have theirs in the file too
		const used = new Set<number>();

		glb.parts.forEach(({start, count}) => glb.indices.subarray(start, start + count).forEach(index => used.add(index)));

		for (const [x, y, z, turn, scale, wide = scale, deep = wide] of places) {
			const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
			const moved: Map<number, number> = new Map();

			for (const index of used) {
				const [px, py, pz] = [glb.position[index * 3] * wide, glb.position[index * 3 + 1] * scale, glb.position[index * 3 + 2] * deep];
				const [nx, ny, nz] = [glb.normal[index * 3] / wide, glb.normal[index * 3 + 1] / scale, glb.normal[index * 3 + 2] / deep];
				const length = Math.hypot(nx, ny, nz) || 1;

				moved.set(index, position.length / 3);
				position.push(x + px * cos + pz * sin, y + py, z - px * sin + pz * cos);
				normal.push((nx * cos + nz * sin) / length, ny / length, (nz * cos - nx * sin) / length);
				color.push(glb.color[index * 3], glb.color[index * 3 + 1], glb.color[index * 3 + 2]);
				uv.push(glb.uv[index * 2], glb.uv[index * 2 + 1]);
			}

			for (const part of glb.parts) {
				const key = getLook(part, pictures);

				if (!looks.has(key)) {
					looks.set(key, {part, indices: []});
				}

				const {indices} = looks.get(key);

				glb.indices.subarray(part.start, part.start + part.count).forEach(index => indices.push(moved.get(index)));
			}
		}
	}

	const indices: number[] = [];
	const parts = [...looks.values()].map(({part, indices: own}): GLBPart => {
		const start = indices.length;

		own.forEach(index => indices.push(index));
		return {...part, start, count: own.length};
	});

	return {
		position: new Float32Array(position), normal: new Float32Array(normal), color: new Float32Array(color), uv: new Float32Array(uv),
		indices: new Uint32Array(indices), parts, tint: new Uint8Array(position.length / 3)
	};
}

/** A small model of this site */
export const parseReserved = async (folder: string, file: string): Promise<any> => buildModel(joinPlain(parseGLB(await fetchReserved(folder, file))));

/** @param isConverted made by tools/scenery: the names of its materials say how they are drawn */
export async function buildModel(glb: GLBGeometry, isConverted: boolean = false): Promise<any> {
	const shared: [string, Float32Array, number][] = [
		['position', glb.position, 3], ['normal', glb.normal, 3], ['color', glb.color, 3], ['uv', glb.uv, 2]
	];
	const attributes = shared.map(([name, array, size]) => [name, new THREE.BufferAttribute(array, size)] as const);
	const textures: Map<Uint8Array, Promise<any>> = new Map();
	const group = new THREE.Group();

	for (const part of glb.parts) {
		const geometry = new THREE.BufferGeometry();

		for (const [name, one] of attributes) {
			geometry.setAttribute(name, one);
		}

		geometry.setIndex(new THREE.BufferAttribute(glb.indices.subarray(part.start, part.start + part.count), 1));
		computeBounds(geometry);

		if (part.image && !textures.has(part.image.bytes)) {
			textures.set(part.image.bytes, toTexture(part.image));
		}

		const material = new THREE.MeshStandardNodeMaterial({
			map: part.image ? await textures.get(part.image.bytes) : null,
			vertexColors: true,
			roughness: part.material.roughness,
			// there is nothing around for metal to mirror: it would be black
			metalness: Math.min(part.material.metalness, 0.3)
		});

		if (part.material.cutoff !== undefined) {
			material.alphaTest = part.material.cutoff;
			material.side = THREE.DoubleSide;
		}

		if (isConverted) {
			material.flatShading = !part.name.startsWith('round');

			if (part.material.isTwoSided) {
				material.side = THREE.DoubleSide;
			}

			if (part.name.startsWith('glow')) {
				material.emissiveNode = attribute('color', 'vec3').mul(lanternLight.mul(NightGlow).add(Glow));
			} else if (part.name.startsWith('neon')) {
				const color = attribute('color', 'vec3');

				material.emissiveNode = (material.map ? texture(material.map, uv()).rgb.mul(color) : color).mul(Neon);
			}
		}

		const mesh = new THREE.Mesh(geometry, material);

		mesh.castShadow = mesh.receiveShadow = true;
		group.add(mesh);
	}

	return group;
}

/** Of the corners its triangles have: the others belong to other parts of the model */
function computeBounds(geometry: any): void {
	const {position} = geometry.attributes;
	const box = new THREE.Box3();
	const point = new THREE.Vector3();

	for (const index of geometry.index.array) {
		box.expandByPoint(point.fromBufferAttribute(position, index));
	}

	geometry.boundingBox = box;
	geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
}
