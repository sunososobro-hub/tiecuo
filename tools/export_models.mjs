// Write the doors and blank shop signs that the game builds in code as GLB files, ready for the model library.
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
		contents: `export {default as door} from '~/app/objects/models/doorModel';
			export {default as signs} from '~/app/objects/models/ShopSignModels';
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

/** The white vertices of a blank sign are the ones the game colors: they go into a node called `tint` */
function split(name, {position, normal, color, indices}, tinted) {
	const groups = [[], []];
	for (let i = 0; i < indices.length; i += 3) {
		const white = tinted && [0, 1, 2].every(k => color[indices[i] * 3 + k] > 0.999);
		groups[white ? 0 : 1].push(...indices.subarray(i, i + 3));
	}
	return groups.map((list, g) => {
		const used = [...new Set(list)], pick = a => new Float32Array(used.flatMap(v => [...a.subarray(v * 3, v * 3 + 3)]));
		return {name: g === 0 ? 'tint' : name, position: pick(position), normal: pick(normal), color: pick(color).map(toLinear), indices: new Uint32Array(list.map(v => used.indexOf(v)))};
	}).filter(part => part.indices.length);
}

function toGLB(parts) {
	const arrays = [], accessors = [], views = [];
	let offset = 0;
	const add = (a, type, target, bounds) => {
		views.push({buffer: 0, byteOffset: offset, byteLength: a.byteLength, target});
		accessors.push({bufferView: arrays.length, componentType: type === 'SCALAR' ? 5125 : 5126, count: type === 'SCALAR' ? a.length : a.length / 3, type, ...bounds});
		offset += a.byteLength;
		return arrays.push(a) - 1;
	};
	const meshes = parts.map(({position, normal, color, indices}) => {
		const at = i => [0, 1, 2].map(k => position.filter((_, n) => n % 3 === k).reduce((a, b) => Math[i](a, b)));
		return {primitives: [{
			attributes: {POSITION: add(position, 'VEC3', 34962, {min: at('min'), max: at('max')}), NORMAL: add(normal, 'VEC3', 34962), COLOR_0: add(color, 'VEC3', 34962)},
			indices: add(indices, 'SCALAR', 34963), material: 0
		}]};
	});
	const json = {
		asset: {version: '2.0'}, scene: 0, scenes: [{nodes: parts.map((_, i) => i)}], nodes: parts.map(({name}, mesh) => ({name, mesh})), meshes,
		materials: [{pbrMetallicRoughness: {baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1}}],
		buffers: [{byteLength: offset}], bufferViews: views, accessors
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
const models = [['door_wood_narrow', door('part')], ['door_wood_wide', door('map')],
	...[1, 2, 3].map(chars => [`shop_sign_blank_${chars}`, signs.getBlank(chars, 0xFFFFFF), true])];
for (const [name, model, tinted] of models) {
	const parts = split(name, model, tinted), file = toGLB(parts);
	const back = parseGLB(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
	for (const key of ['position', 'normal', 'color']) {
		const written = parts.flatMap(part => [...part[key]]);
		assert.ok(back[key].length === written.length && back[key].every((v, i) => Math.abs(v - written[i]) < 1e-5), `${name} ${key}`);
	}
	assert.strictEqual(back.indices.length, model.indices.length, name);
	assert.strictEqual(back.tint.some(Boolean), Boolean(tinted), name);
	fs.writeFileSync(path.join(out, name + '.glb'), file);
}
console.log(models.length, 'models in', out);
