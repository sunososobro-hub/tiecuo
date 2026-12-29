import getForestRoom, {readForestRoom, RoomReach} from "~/lib/tile-processing/tile3d/forestRoom";
import {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {getForestShares} from "~/app/three/forestLand";

jest.mock('three/webgpu', () => ({}), {virtual: true});
jest.mock('three/tsl', () => ({}), {virtual: true});
jest.mock('~/app/three/groundNodes', () => ({}));
jest.mock('~/app/three/forestParts', () => ({}));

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

	it('should keep the road free, let shrubs up to it and trees a few meters away', () => {
		const room = getForestRoom({
			areas: [everywhere], polylines: [line({type: 'path', pathType: 'roadway', width: 6}, [0, 300], [Size, 330])], nodes: []
		}, 1);
		const y = 300 + 30 * 200 / Size;

		expect(getForestShares(at(room, 200, y)).plants).toBe(0);
		expect(getForestShares(at(room, 200, y + 2.9)).plants).toBe(0);
		expect(getForestShares(at(room, 200, y + 4.5)).plants).toBe(1);
		expect(getForestShares(at(room, 200, y + 4.5)).trees).toBe(0);
		expect(getForestShares(at(room, 200, y + 4.5)).edge).toBeGreaterThan(0.8);
		expect(getForestShares(at(room, 200, y - 8)).trees).toBe(1);
		expect(getForestShares(at(room, 200, y - 13)).edge).toBe(0);
	});

	it('should let the crowns close over a trail', () => {
		const room = getForestRoom({
			areas: [everywhere], polylines: [line({type: 'path', pathType: 'footway', width: 2}, [0, 300], [Size, 300])], nodes: []
		}, 1);

		expect(getForestShares(at(room, 200, 300.5)).plants).toBe(0);
		expect(getForestShares(at(room, 200, 303.5)).trees).toBe(1);
	});

	it('should leave out houses, clearings and water, and have only low plants under wires', () => {
		const wood = area('forest', square(-12, -12, Size + 12, Size + 12), square(100, 100, 160, 160));
		const room = getForestRoom({
			areas: [wood, area('building', square(300, 300, 312, 310)), area('water', square(400, 0, 440, 200))],
			polylines: [line({type: 'powerLine'}, [500, 0], [500, Size])],
			nodes: [{...node(500, 300), descriptor: {type: 'transmissionTower'}}]
		}, 1);

		for (const [x, y] of [[130, 130], [306, 305], [420, 100]]) {
			expect(at(room, x, y)).toBeLessThan(0);
		}

		expect(getForestShares(at(room, 500, 100)).trees).toBe(0);
		expect(getForestShares(at(room, 500, 100)).plants).toBe(1);
		expect(at(room, 500, 300)).toBeLessThan(0);
		expect(at(room, 200, 400)).toBeCloseTo(RoomReach, 1);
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

	it('should leave cliffs bare, and the walls beside roads', () => {
		expect(getForestShares(16, 0.9)).toEqual({trees: 1, plants: 1, edge: 0});
		expect(getForestShares(16, 2)).toMatchObject({trees: 0, plants: 0});
		expect(getForestShares(3, 0.4).plants).toBe(1);
		expect(getForestShares(3, 0.9).plants).toBe(0);
	});
});
