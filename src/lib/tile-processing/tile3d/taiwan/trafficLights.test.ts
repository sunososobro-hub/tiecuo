import getTrafficLights, {hidesTrafficLight, SignalRoad, TrafficLight} from "~/lib/tile-processing/tile3d/taiwan/trafficLights";

const road = (points: [number, number][], oneway: number = 0): SignalRoad =>
	({points, halfWidth: 4, isRoadway: true, pathClass: 'secondary', oneway});
const open = (): boolean => false;
/** The way the traffic drives that looks at it */
const getTravel = ({rotation}: TrafficLight): [number, number] => [-Math.sin(rotation), -Math.cos(rotation)];

describe('traffic lights', () => {
	const cross = [road([[0, 100], [100, 100], [200, 100]]), road([[100, 0], [100, 100], [100, 200]])];

	test('one for each approach of a crossroads, off the road on the far right', () => {
		const lights = getTrafficLights([[100, 100]], cross, open, 200);

		expect(lights.length).toBe(4);

		for (const light of lights) {
			const [dx, dz] = [light.x - 100, light.z - 100];
			const [tx, tz] = getTravel(light);

			expect(Math.abs(dx)).toBeGreaterThan(4);
			expect(Math.abs(dz)).toBeGreaterThan(4);
			expect(dx * tx + dz * tz).toBeGreaterThan(4);
			expect(dx * -tz + dz * tx).toBeGreaterThan(4);
		}
	});

	test('signals drawn at the stop lines mean the junction', () => {
		const atJunction = getTrafficLights([[100, 100]], cross, open, 200);
		const atStopLines = getTrafficLights([[80, 100], [120, 100], [100, 80], [100, 120]], cross, open, 200);

		expect(atStopLines).toEqual(atJunction);
	});

	test('a crossing of divided roads is one: nothing in its middle', () => {
		// Traffic keeps to the right: x runs north, z east
		const divided = [
			road([[0, 110], [90, 110], [110, 110], [200, 110]], 1), road([[0, 90], [90, 90], [110, 90], [200, 90]], -1),
			road([[90, 0], [90, 90], [90, 110], [90, 200]], 1), road([[110, 0], [110, 90], [110, 110], [110, 200]], -1)
		];

		for (const signals of [[[90, 90], [90, 110], [110, 90], [110, 110]], [[90, 90]]] as [number, number][][]) {
			const lights = getTrafficLights(signals, divided, open, 200);

			expect(lights.length).toBe(4);
			lights.forEach(light => expect(Math.max(Math.abs(light.x - 100), Math.abs(light.z - 100))).toBeGreaterThan(14));
		}
	});

	test('a road that ends at the junction looks at the far kerb', () => {
		const lights = getTrafficLights([[100, 100]], [cross[0], road([[100, 0], [100, 100]])], open, 200);

		expect(lights.length).toBe(3);
		expect(lights.some(light => getTravel(light)[1] > 0.9 && light.z > 104)).toBe(true);
	});

	test('a side road that touches a straight one between its points is a junction', () => {
		expect(getTrafficLights([[100, 100]], [road([[0, 100], [200, 100]]), road([[100, 0], [100, 100]])], open, 200).length).toBe(3);
	});

	test('a pedestrian crossing: one for each way, also with a signal on both sides of it', () => {
		const long = [road([[0, 100], [200, 100]])];

		expect(getTrafficLights([[100, 100]], long, open, 200).length).toBe(2);
		expect(getTrafficLights([[95, 100], [105, 100]], long, open, 200).length).toBe(2);
		expect(getTrafficLights([[100, 100]], [road([[0, 100], [200, 100]], 1)], open, 200).length).toBe(1);
	});

	test('a crossing on the border of two tiles is not lit twice', () => {
		const shift = (roads: SignalRoad[], by: number): SignalRoad[] =>
			roads.map(r => ({...r, points: r.points.map(([x, z]) => <[number, number]>[x + by, z])}));
		// The junction is 5 m outside of one tile and inside the other
		expect(getTrafficLights([[205, 100]], shift(cross, 105), open, 200)).toEqual([]);
		expect(getTrafficLights([[5, 100]], shift(cross, -95), open, 200).length).toBe(4);
	});

	test('nothing without a road or where all is built up', () => {
		expect(getTrafficLights([[20, 20]], cross, open, 200)).toEqual([]);
		expect(getTrafficLights([[100, 100]], cross.map(r => ({...r, pathClass: 'service'})), open, 200)).toEqual([]);
		expect(getTrafficLights([[100, 100]], cross, () => true, 200)).toEqual([]);
	});

	test('trees keep out of the arm and of the view of the lamps', () => {
		const [light] = getTrafficLights([[100, 100]], cross, open, 200);
		const [tx, tz] = getTravel(light);

		expect(hidesTrafficLight({x: light.x - tx * 8, z: light.z - tz * 8}, [light])).toBe(true);
		expect(hidesTrafficLight({x: light.x + tx * 8, z: light.z + tz * 8}, [light])).toBe(false);
	});
});
