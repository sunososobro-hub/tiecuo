import readCharacter from "./readCharacter";
import '../../../../partmoor/actions/stills.js';

/** One triangle on two bones, as small as a character can be */
function glb(change: (gltf: any) => void = (): void => {}): ArrayBuffer {
	const chunks: ArrayBufferView[] = [
		new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0]),
		new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
		new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]),
		new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
		new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1]),
		new Uint8Array([1, 2, 3, 4])
	];
	let length = 0;
	const views = chunks.map(chunk => {
		const view = {byteOffset: length, byteLength: chunk.byteLength};
		length += chunk.byteLength;
		return view;
	});
	const accessor = (bufferView: number, componentType: number, count: number, type: string): object => ({bufferView, componentType, count, type});
	const gltf = {
		scenes: [{nodes: [0, 2]}],
		nodes: [{name: 'Root', children: [1]}, {name: 'Head', translation: [0, 1, 0]}, {mesh: 0, skin: 0}],
		meshes: [{primitives: [{material: 0, attributes: {POSITION: 0, NORMAL: 1, JOINTS_0: 2, WEIGHTS_0: 3}}]}],
		skins: [{joints: [0, 1], inverseBindMatrices: 4}],
		materials: [{pbrMetallicRoughness: {baseColorTexture: {index: 0}}}],
		textures: [{source: 0}],
		images: [{bufferView: 5, mimeType: 'image/jpeg'}],
		accessors: [accessor(0, 5126, 3, 'VEC3'), accessor(1, 5126, 3, 'VEC3'), accessor(2, 5121, 3, 'VEC4'),
			{...accessor(3, 5121, 3, 'VEC4'), normalized: true}, accessor(4, 5126, 2, 'MAT4')],
		bufferViews: views
	};
	change(gltf);

	let json = JSON.stringify(gltf);
	json += ' '.repeat((4 - json.length % 4) % 4);
	const out = new Uint8Array(28 + json.length + length);
	const header = new DataView(out.buffer);
	[0x46546C67, 2, out.length, json.length, 0x4E4F534A].forEach((v, i) => header.setUint32(i * 4, v, true));
	out.set(Buffer.from(json), 20);
	header.setUint32(20 + json.length, length, true);
	chunks.forEach((c, i) => out.set(new Uint8Array(c.buffer), 28 + json.length + views[i].byteOffset));

	return out.buffer;
}

describe('readCharacter', () => {
	test('is posed like any other person', () => {
		const character = readCharacter(glb());

		expect(character.bones.map(b => [b.name, b.parent, b.at])).toEqual([['Root', -1, [-0, -0, -0]], ['Head', 0, [-0, 1, -0]]]);
		expect(Array.from(character.picture.bytes)).toEqual([1, 2, 3, 4]);

		// the head turns half round: only the point that hangs on it moves
		const {position} = Partmoor.bakePose({...character, sex: 'male', tall: 1}, new Map([['Head.rotation', [0, 1, 0, 0]]]));
		expect(Array.from(position).map(v => Math.round(v))).toEqual([0, 0, 0, 1, 0, 0, 0, 2, 0]);
	});

	test('refuses a model turned at rest', () => {
		expect(() => readCharacter(glb(g => g.nodes[1].rotation = [0, 1, 0, 0]))).toThrow('Head');
	});
});
