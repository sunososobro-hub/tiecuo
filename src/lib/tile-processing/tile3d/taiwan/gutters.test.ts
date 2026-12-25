import {getGutters, getManholes, GutterRoad, ManholeGap} from "./gutters";

const road = (points: [number, number][], id: number = 1): GutterRoad => ({points, halfWidth: 3, roadClass: 'residential', id});
const all = (): boolean => true;

test('both edges of a street get covers, inside the roadway', () => {
	const gutters = getGutters([road([[0, 0], [100, 0]])], all);

	expect(gutters.map(line => line[0][1]).sort()).toEqual([-2.775, 2.775]);
	expect(gutters.every(([a, b]) => a[0] === 0 && b[0] === 100)).toBe(true);
});

test('covers break at a junction but not where a street goes on', () => {
	expect(getGutters([road([[0, 0], [100, 0]]), road([[50, -50], [50, 50]], 2)], all).length).toBe(8);
	expect(getGutters([road([[0, 0], [50, 0]]), road([[50, 0], [100, 0]], 2)], all).length).toBe(4);
});

test('footways get nothing', () => {
	const footway = {...road([[0, 0], [100, 0]]), roadClass: null as string};

	expect(getGutters([footway], all)).toEqual([]);
	expect(getManholes([footway], all)).toEqual([]);
});

test('manholes are 20 to 40 meters apart', () => {
	const xs = getManholes([road([[0, 0], [33, 0], [500, 0]])], all).map(([a]) => a[0]);

	expect(xs.length).toBeGreaterThan(10);

	for (let i = 1; i < xs.length; i++) {
		expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(ManholeGap[0] - 1e-9);
		expect(xs[i] - xs[i - 1]).toBeLessThanOrEqual(ManholeGap[1] + 1e-9);
	}
});
