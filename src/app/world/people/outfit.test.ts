import {coverBody, fitOutfit} from './outfit';

const bones = (tall: number): any[] => Array.from({length: 15}, (_, i) => ({at: [0, i === 2 ? 1.515 * tall : 1, 0]}));
const mesh = (bone: number, position: number[]): any => ({
	position: new Float32Array(position), indices: new Uint32Array([0, 1, 2]),
	joints: new Uint8Array([bone, 0, 0, 0, bone, 0, 0, 0, bone, 0, 0, 0]),
	weights: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0])
});

test('the outfit goes with the bones of a taller wearer', () => {
	const fitted = fitOutfit(mesh(2, [0, 1.6, 0, 0, 1.6, 0, 0, 1.6, 0]), bones(1), bones(1.1), 0);

	expect(fitted.position[1]).toBeCloseTo(1.6 * 1.1, 4);
});

test('the face stays, hands and trunk are covered', () => {
	const face = [0, 1.6, 0.1, 0.01, 1.6, 0.1, 0, 1.61, 0.1];

	expect(coverBody(mesh(8, face), bones(1)).indices.length).toBe(0);
	expect(coverBody(mesh(2, face), bones(1)).indices.length).toBe(3);
	expect(coverBody(mesh(1, face), bones(1)).indices.length).toBe(0);
});
