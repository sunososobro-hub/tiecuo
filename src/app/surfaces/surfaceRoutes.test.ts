import {describe, expect, it} from "@jest/globals";
import * as fs from "fs";
import * as path from "path";
import parseGLB from "~/app/objects/models/parseGLB";
import {ApprovedRoutes, getBoxUV, getRoutes, getSurfaceAttributes, PreviewRoutes} from "./surfaceRoutes";

const load = (name: string): ReturnType<typeof parseGLB> => {
	const file = fs.readFileSync(path.join(__dirname, '../../resources/models', `${name}.glb`));

	return parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
};

describe('surface routes', () => {
	it('draws nothing new unless asked, and nothing that is not approved', () => {
		expect(getRoutes('')).toBe(ApprovedRoutes);
		expect(getRoutes('?pbr=test&engine=old')).toBe(ApprovedRoutes);
		expect(getRoutes('?pbr=test')).toBe(PreviewRoutes);
		expect(Object.keys(ApprovedRoutes)).toHaveLength(0);
		expect(getSurfaceAttributes('water_tank', load('water_tank'), ApprovedRoutes)).toBeUndefined();
		expect(getSurfaceAttributes('bench', load('water_tank'), PreviewRoutes)).toBeUndefined();
	});

	it('marks only the metal of a water tank and keeps the UV of the file', () => {
		const model = load('water_tank');
		const {uv, mask} = getSurfaceAttributes('water_tank', model, PreviewRoutes);
		const metal = model.parts.filter(part => part.material.name === 'metal');
		const marked = new Set(metal.flatMap(part => Array.from(model.indices.slice(part.start, part.start + part.count))));

		expect(uv).toBe(model.uv);
		expect(mask.reduce((sum, value) => sum + value, 0)).toBe(marked.size);
		expect(marked.size).toBeLessThan(mask.length);
	});

	it.each([['steelFloorFrame', 'site_floor_frame'], ['steelTop', 'site_top']])('draws %s with the UV of its file, a unit a metre', (name, file) => {
		const model = load(file);
		const {uv} = getSurfaceAttributes(name, model, PreviewRoutes);
		const length = (values: Float32Array, size: number, a: number, b: number): number =>
			Math.hypot(...Array.from({length: size}, (_, k) => values[a * size + k] - values[b * size + k]));

		expect(uv).toBe(model.uv);

		for (let i = 0; i < model.indices.length; i += 3) {
			const [a, b] = [model.indices[i], model.indices[i + 1]];

			expect(length(uv, 2, a, b)).toBeCloseTo(length(model.position, 3, a, b), 3);
		}
	});

	it('makes a UV in metres for a model that has none', () => {
		const model = load('site_top');
		const {uv} = getSurfaceAttributes('steelTop', {...model, uv: new Float32Array(model.uv.length)}, PreviewRoutes);

		expect(uv).toEqual(getBoxUV(model.position, model.normal));
		expect(Array.from(getBoxUV(new Float32Array([1, 2, 3]), new Float32Array([0, 1, 0])))).toEqual([1, 3]);
	});
});

/** A triangle whose material has all three pictures, packed as core glTF or through EXT_texture_webp, inside or beside the file */
function makeGLB(isWebP: boolean, isExternal: boolean): ArrayBuffer {
	const binary = new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 2, 3]).buffer);
	const json = {
		scenes: [{nodes: [0]}], nodes: [{mesh: 0}], meshes: [{primitives: [{attributes: {POSITION: 0, NORMAL: 1}, material: 0}]}],
		accessors: [0, 1].map(i => ({bufferView: i, componentType: 5126, count: 3, type: 'VEC3'})),
		bufferViews: [{byteOffset: 0, byteLength: 36}, {byteOffset: 36, byteLength: 36}, {byteOffset: 72, byteLength: 4}, {byteOffset: 76, byteLength: 4}, {byteOffset: 80, byteLength: 4}],
		materials: [{normalTexture: {index: 1}, pbrMetallicRoughness: {baseColorTexture: {index: 0}, metallicRoughnessTexture: {index: 2}}}],
		textures: [0, 1, 2].map(i => isWebP ? {extensions: {EXT_texture_webp: {source: i}}} : {source: i}),
		images: ['c', 'n', 'orm'].map((name, i) => isExternal ? {uri: `${name}.png`} : {bufferView: i + 2, mimeType: isWebP ? 'image/webp' : 'image/png'})
	};
	const text = new TextEncoder().encode(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4));
	const file = new Uint8Array(28 + text.length + binary.length);
	const view = new DataView(file.buffer);

	[0x46546C67, 2, file.length, text.length, 0x4E4F534A].forEach((value, i) => view.setUint32(i * 4, value, true));
	file.set(text, 20);
	view.setUint32(20 + text.length, binary.length, true);
	view.setUint32(24 + text.length, 0x004E4942, true);
	file.set(binary, 28 + text.length);

	return file.buffer;
}

describe('pictures of a material', () => {
	for (const isWebP of [false, true]) {
		for (const isExternal of [false, true]) {
			it(`finds colour, normal and ORM (${isWebP ? 'webp' : 'png'}, ${isExternal ? 'beside' : 'inside'})`, () => {
				const [part] = parseGLB(makeGLB(isWebP, isExternal)).parts;

				if (isExternal) {
					expect([part.imageURI, part.material.normalURI, part.material.surfaceURI]).toEqual(['c.png', 'n.png', 'orm.png']);
				} else {
					expect([part.image, part.material.normal, part.material.surface].map(image => image?.bytes.length)).toEqual([4, 4, 4]);
				}
			});
		}
	}
});
