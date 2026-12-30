import '../../../../partmoor/random.js';
import giveFace from './faces';

const mesh = (): any => ({
	// head, tee, hair
	position: new Float32Array([0.05, 1.55, 0.12, 0.1, 1.45, 0.02, 0.02, 1.7, 0]),
	normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 0]),
	color: new Float32Array(9).fill(1),
	joints: new Uint8Array(12).fill(2),
	weights: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
	indices: new Uint32Array([0, 1, 2])
});
const person = (): any => ({
	levels: [mesh()],
	parts: [{head: [0, 1], tee: [1, 2], hair: [2, 3]}],
	bones: [{name: 'Head', at: [0, 1.458, 0]}],
	extras: {}
});

test('the first of a kind keeps the face it was made with', () => {
	expect(giveFace(person(), 0)).toBeNull();
});

test('the same number is the same face, another number another one, and the clothes stay', () => {
	const given = person();
	const [one, again, other] = [1, 1, 2].map(number => giveFace(given, number).levels[0]);

	expect(again.position).toEqual(one.position);
	expect(other.position).not.toEqual(one.position);
	expect(one.position.slice(3, 6)).toEqual(given.levels[0].position.slice(3, 6));
	expect(one.color.slice(3, 6)).toEqual(given.levels[0].color.slice(3, 6));
	// what lies on the face moves as the face does
	expect(giveFace(given, 1).bend(given.levels[0]).position.slice(0, 3)).toEqual(one.position.slice(0, 3));
});
