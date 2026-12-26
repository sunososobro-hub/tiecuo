import getTrafficLights, {SignalRoad} from "~/lib/tile-processing/tile3d/taiwan/trafficLights";

const road = (points: [number, number][], oneway: number = 0): SignalRoad => ({points, halfWidth: 4, roadClass: 'secondary', oneway});
const open = (): boolean => false;

describe('traffic lights', () => {
	const cross = [road([[0, 50], [50, 50], [100, 50]]), road([[50, 0], [50, 50], [50, 100]])];

	test('one for each approach of a crossroads, off the road on the far right', () => {
		const lights = getTrafficLights([[50, 50]], cross, open, 100);

		expect(lights.length).toBe(4);

		for (const {x, z, rotation} of lights) {
			expect(Math.abs(x - 50)).toBeGreaterThan(4);
			expect(Math.abs(z - 50)).toBeGreaterThan(4);

			const [tx, tz] = [-Math.sin(rotation), -Math.cos(rotation)];
			expect((x - 50) * tx + (z - 50) * tz).toBeGreaterThan(0);
			expect((x - 50) * -tz + (z - 50) * tx).toBeGreaterThan(0);
		}
	});

	test('only the way traffic comes on a one-way road', () => {
		expect(getTrafficLights([[30, 50]], [road([[0, 50], [100, 50]], 1)], open, 100).length).toBe(1);
		expect(getTrafficLights([[30, 50]], [road([[0, 50], [100, 50]])], open, 100).length).toBe(2);
	});

	test('nodes on each arm of one junction do not double the poles', () => {
		const lights = getTrafficLights([[50, 50], [52, 50]], cross, open, 100);

		expect(lights.length).toBe(4);
	});

	test('nothing without a road, outside the tile or where all is built up', () => {
		expect(getTrafficLights([[20, 20]], cross, open, 100)).toEqual([]);
		expect(getTrafficLights([[50, 50]], cross, open, 40)).toEqual([]);
		expect(getTrafficLights([[50, 50]], cross, () => true, 100)).toEqual([]);
	});
});
