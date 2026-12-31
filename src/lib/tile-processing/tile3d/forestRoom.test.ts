import getForestRoom, {readForestRoom, RoomReach} from "~/lib/tile-processing/tile3d/forestRoom";
import {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";

const Size = 611.4962158203125;
const node = (x: number, y: number): any => ({x, y, descriptor: {}});
const area = (type: string, ...rings: [number, number][][]): any => ({
	descriptor: {type},
	rings: rings.map((ring, i) => ({
		type: i ? VectorAreaRingType.Inner : VectorAreaRingType.Outer, nodes: ring.map(([x, y]) => node(x, y))
	}))
});
const square = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const line = (descriptor: any, ...points: [number, number][]): any => ({descriptor, nodes: points.map(([x, y]) => node(x, y))});
const everywhere = area('forest', square(-12, -12, Size + 12, Size + 12));
const at = (room: Uint8Array, x: number, y: number): number => readForestRoom(room, x / Size, y / Size);

describe('Where the dense wood stands', () => {
	it('should be nowhere without a wood', () => {
		expect(getForestRoom({areas: [area('grass', square(0, 0, 99, 99))], polylines: [], nodes: []}, 1)).toBeNull();
	});

	it('should reach over the seam to the next tile', () => {
		const room = getForestRoom({areas: [everywhere], polylines: [], nodes: []}, 1);

		for (const [x, y] of [[0, 0], [Size, Size], [0, 300], [300, 300]]) {
			expect(at(room, x, y)).toBeCloseTo(RoomReach, 1);
		}
	});

	it('should keep off sidewalks and the concrete in front of houses, but grow beside grass painted on the map', () => {
		const triangle = new Float32Array([100, 0, 100, 160, 0, 100, 100, 0, 160]);
		const room = getForestRoom({areas: [everywhere], polylines: [], nodes: []}, 1, [
			{zIndex: ZIndexMap.ConcreteArea, positionBuffer: triangle},
			{zIndex: ZIndexMap.Grass, positionBuffer: triangle.map(v => v && v + 200)}
		]);

		expect(at(room, 115, 115)).toBeLessThan(0);
		expect(at(room, 315, 315)).toBeCloseTo(RoomReach, 1);
	});

	it('should count the meters from the edge of a road, a trail and a house', () => {
		const room = getForestRoom({
			areas: [everywhere, area('building', square(300, 400, 312, 410))],
			polylines: [
				line({type: 'path', pathType: 'roadway', width: 6}, [0, 300], [Size, 300]),
				line({type: 'path', pathType: 'footway', width: 2}, [0, 200], [Size, 200])
			],
			nodes: []
		}, 1);

		expect(at(room, 200, 300)).toBeLessThan(0);
		expect(at(room, 200, 200)).toBeLessThan(0.8);
		expect(at(room, 306, 405)).toBeLessThan(0);
		expect(at(room, 200, 308)).toBeGreaterThan(at(room, 200, 304));
		expect(at(room, 200, 250)).toBeCloseTo(RoomReach, 1);
	});
});
