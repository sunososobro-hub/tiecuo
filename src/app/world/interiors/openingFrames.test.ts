import {describe, expect, it} from "@jest/globals";
import {openPart} from "~/lib/game/lids";
import {frameName, Frames, splitByLid} from "./openingFrames";
import type {FurniturePart} from "./loadFurniture";

const part = (node: string, pivot: number[], points: number[][]): FurniturePart => ({
	picture: null, node, pivot, buffers: {
		position: new Float32Array(points.flat()), normal: new Float32Array(points.flatMap(() => [0, 0, 1])),
		uv: new Float32Array(points.length * 2), color: new Float32Array(points.length * 3),
		indices: new Uint32Array(points.map((_, i) => i)), boundingBox: null
	}
});

describe('furniture that opens', () => {
	it('swings a door outwards round its hinge', () => {
		const {position} = openPart('door_L', {swing: -1.95}, 1, new Float32Array([0, 1, 0.3]), new Float32Array([0, 0, 1]), [-0.65, 0, 0.3]);

		expect(position[2]).toBeGreaterThan(0.8);
		expect(position[1]).toBe(1);
	});

	it('draws the body as it is and the doors once for every step', () => {
		const names = splitByLid('wardrobe', [part('body', [0, 0, 0], [[0, 0, 0]]), part('door_L', [-0.65, 0, 0.3], [[0, 1, 0.3]])]);

		expect(names.get('wardrobe').map(o => o.node)).toEqual(['body']);
		expect(names.size).toBe(Frames + 2);
		expect(names.get(frameName('wardrobe', 0, -1))[0].buffers.position[2]).toBeCloseTo(0.3);
		expect(names.get(frameName('wardrobe', Frames, 1))[0].buffers.position[2]).toBeGreaterThan(0.8);
	});

	it('turns up a bed sheet on the side asked for only', () => {
		const names = splitByLid('bed_skirt', [part('cloth_L', [0, 0, 0], [[-0.76, 0.01, 0.24]]), part('cloth_R', [0, 0, 0], [[0.76, 0.01, 0.24]])]);
		const [left, right] = names.get(frameName('bed_skirt', Frames, -1));

		expect(left.buffers.position[1]).toBeGreaterThan(0.2);
		expect(right.buffers.position[1]).toBeCloseTo(0.01);
	});
});
