// Write the doors and shop signs (their shapes are in tools/built/, the game itself only reads the files) as GLB, ready for the model library.
//   node tools/export_models.mjs <folder>
// Each file is read back with the game's own parseGLB and compared, so it looks the same as the built one.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';

const out = process.argv[2], root = path.join(import.meta.dirname, '..');
assert.ok(out, 'usage: node tools/export_models.mjs <folder>');
const bundle = await esbuild.build({
	stdin: {
		contents: `export {default as door} from './tools/built/doorModel';
			export {default as signs} from './tools/built/ShopSignModels';
			export {default as parseGLB} from '~/app/objects/models/parseGLB';`,
		resolveDir: root, loader: 'ts'
	},
	bundle: true, format: 'esm', platform: 'node', write: false, tsconfig: path.join(root, 'tsconfig.json'),
	// only needed to load models, which is not done here
	plugins: [{name: 'no-library', setup: b => {
		b.onResolve({filter: /ModelLibrary$/}, () => ({path: 'library', namespace: 'empty'}));
		b.onLoad({filter: /.*/, namespace: 'empty'}, () => ({contents: 'export default {}'}));
	}}]
});
const {door, signs, parseGLB} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const toLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

function toGLB({position, normal, color, indices}) {
	const arrays = [position, normal, color.map(toLinear), indices];
	let offset = 0;
	const views = arrays.map((a, i) => {
		const view = {buffer: 0, byteOffset: offset, byteLength: a.byteLength, target: i < 3 ? 34962 : 34963};
		offset += a.byteLength;
		return view;
	});
	const count = position.length / 3, at = i => [0, 1, 2].map(k => position.filter((_, n) => n % 3 === k).reduce((a, b) => Math[i](a, b)));
	const json = {
		asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{mesh: 0}],
		meshes: [{primitives: [{attributes: {POSITION: 0, NORMAL: 1, COLOR_0: 2}, indices: 3, material: 0}]}],
		materials: [{pbrMetallicRoughness: {baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1}}],
		buffers: [{byteLength: offset}], bufferViews: views,
		accessors: [
			{bufferView: 0, componentType: 5126, count, type: 'VEC3', min: at('min'), max: at('max')},
			{bufferView: 1, componentType: 5126, count, type: 'VEC3'},
			{bufferView: 2, componentType: 5126, count, type: 'VEC3'},
			{bufferView: 3, componentType: 5125, count: indices.length, type: 'SCALAR'}
		]
	};
	const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4, fill)]);
	const chunk = (b, type) => { const head = Buffer.alloc(8); head.writeUInt32LE(b.length, 0); head.writeUInt32LE(type, 4); return Buffer.concat([head, b]); };
	const body = Buffer.concat([
		chunk(pad(Buffer.from(JSON.stringify(json)), 0x20), 0x4E4F534A),
		chunk(Buffer.concat(arrays.map(a => Buffer.from(a.buffer, a.byteOffset, a.byteLength))), 0x004E4942)
	]);
	const header = Buffer.alloc(12);
	header.writeUInt32LE(0x46546C67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + body.length, 8);
	return Buffer.concat([header, body]);
}

fs.mkdirSync(out, {recursive: true});
// numbers, not names: the shops' names stay in the game
const models = [['door_wood_narrow', door('part')], ['door_wood_wide', door('map')],
	...signs.getModels().map((m, i) => [`shop_sign_${String(i + 1).padStart(2, '0')}`, m])];
for (const [name, model] of models) {
	const file = toGLB(model);
	const back = parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
	assert.deepStrictEqual(back.position, model.position, name);
	assert.deepStrictEqual(back.normal.length, model.normal.length, name);
	assert.ok(back.normal.every((v, i) => Math.abs(v - model.normal[i]) < 1e-5), name);
	assert.deepStrictEqual(back.indices, model.indices, name);
	assert.ok(back.color.every((v, i) => Math.abs(v - toLinear(model.color[i])) < 1e-6), name);
	fs.writeFileSync(path.join(out, name + '.glb'), file);
}
console.log(models.length, 'models in', out);
