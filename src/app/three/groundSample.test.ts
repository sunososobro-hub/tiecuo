import {findTriangle, findVertex, groundKindAt, noise} from './groundSample';

const triangle = (height: number, id: number): {position: number[]; normalId: number[]} => ({
	position: [0, height, 0, 10, height, 0, 0, height, 10],
	normalId: [0, 0, 0, id, 0, 0, 0, id, 0, 0, 0, id]
});

describe('what lies at a place', () => {
	it('takes the last of flat things and the raised one over them', () => {
		expect(findTriangle([triangle(0, 3), triangle(0, 1)], 2, 2).id).toBe(1);
		expect(findTriangle([triangle(0.15, 39), triangle(0, 16)], 2, 2).id).toBe(39);
		expect(findTriangle([triangle(0, 3)], 9, 9)).toBeNull();
		expect(findTriangle([triangle(0, 3), triangle(0, 1)], 2, 2, id => id !== 1).id).toBe(3);
	});

	test('the sea under a quay is not found, the sea beside it is (#1173)', () => {
		const list = [triangle(0, 39), triangle(10000, 255)];

		expect(findTriangle(list, 2, 2, undefined, 2.17).id).toBe(39);
		expect(findTriangle([triangle(10000, 255)], 2, 2, undefined, -0.7).id).toBe(255);
		// A beach that stands out of the water: nothing is laid there, the ground itself is seen
		expect(findTriangle([triangle(10000, 255)], 2, 2, undefined, 1)).toBeNull();
		// A river has a height of its own too (mapmoor#214): 18 m, its bed a bit lower or its bank higher
		expect(findTriangle([triangle(30018, 255)], 2, 2, undefined, 17.8).id).toBe(255);
		expect(findTriangle([triangle(20018, 255)], 2, 2, undefined, 19)).toBeNull();
	});

	it('tells the ground underneath apart', () => {
		expect(groundKindAt(5, 5, 0, 0, 0)).toBe('natural');
		expect(groundKindAt(5, 5, 1, 0, 0)).toBe('apron');
		expect(groundKindAt(5, 5, 0, 2, 0)).toBe('steep');
		expect(groundKindAt(5, 5, 0, 0, 10)).toBe('forest');
		expect(noise(-3.5, 7.25)).toBeGreaterThanOrEqual(0);
		expect(noise(-3.5, 7.25)).toBeLessThanOrEqual(1);
	});
});

it('finds the vertex of the triangle of a texture, the last one first', () => {
	const position = [0, 0, 0, 10, 0, 0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 0, 10];

	expect(findVertex(position, [1, 1, 1, 1, 1, 1], 1, 2, 2)).toBe(5);
	expect(findVertex(position, [1, 1, 1, 2, 2, 2], 1, 2, 2)).toBe(2);
	expect(findVertex(position, [1, 1, 1, 1, 1, 1], 1, 9, 9)).toBe(-1);
});
