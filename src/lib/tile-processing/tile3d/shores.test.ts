import {getShoreTriangles, getTownMap, Point, Shores} from "~/lib/tile-processing/tile3d/shores";

const Size = 611.4962158203125;
const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

describe('Banks of rivers and ponds', () => {
	it('is positive on water, negative on land', () => {
		const shores = new Shores([[box(100, 100, 200, 200)]], [], Size, 1);

		expect(shores.getDistance(105, 150)).toBeCloseTo(5);
		expect(shores.getDistance(97, 150)).toBeCloseTo(-3);
	});

	it('knows islands', () => {
		const shores = new Shores([[box(100, 100, 200, 200), box(140, 140, 160, 160)]], [], Size, 1);

		expect(shores.getDistance(145, 150)).toBeCloseTo(-5);
		expect(shores.getDistance(135, 150)).toBeCloseTo(5);
	});

	it('has no bank where two pieces of a river touch', () => {
		const shores = new Shores([[box(100, 100, 200, 200)], [box(200, 100, 300, 200)]], [], Size, 1);

		expect(shores.getDistance(199, 150)).toBeGreaterThan(9);
		expect(shores.getDistance(199, 103)).toBeCloseTo(3);
	});

	it('has no bank where the tile ends', () => {
		const shores = new Shores([[box(-9, 100, Size + 9, 200)]], [], Size, 1);

		expect(shores.getDistance(1, 150)).toBeGreaterThan(9);
		expect(shores.getDistance(Size - 1, 150)).toBeGreaterThan(9);
	});

	it('has no bank where a stream runs into a river', () => {
		const shores = new Shores([[box(100, 100, 200, 200)]], [{points: [[50, 150], [150, 150]], halfWidth: 3}], Size, 1);

		expect(shores.getDistance(100, 150)).toBeCloseTo(4);
		expect(shores.getDistance(60, 155)).toBeCloseTo(-2);
	});

	it('makes triangles facing up, only near the bank and inside the tile', () => {
		const {position, distance} = getShoreTriangles(new Shores([[box(-9, 100, 300, 300)]], [], Size, 1));

		expect(distance.length).toBeGreaterThan(300);
		expect(distance.length).toBeLessThan(6000);

		for (let i = 0; i < position.length; i += 9) {
			const [ax, , az, bx, , bz, cx, , cz] = position.slice(i, i + 9);
			expect((bz - az) * (cx - ax) - (bx - ax) * (cz - az)).toBeGreaterThan(0);
			expect(Math.min(ax, bx, cx, az, bz, cz)).toBeGreaterThanOrEqual(0);
		}
	});

	it('has fewer and larger triangles for the distance, along the same bank (#948)', () => {
		const shores = new Shores([[box(-9, 100, 300, 300)]], [{points: [[400, 50], [400, 500]], halfWidth: 2}], Size, 1);
		const [near, far] = [1, 2].map(coarser => getShoreTriangles(shores, coarser));

		expect(far.distance.length).toBeLessThan(near.distance.length / 2.5);
		expect(far.distance.length).toBeGreaterThan(0);

		far.distance.forEach((distance, i) => {
			expect(distance).toBeCloseTo(shores.getDistance(far.position[i * 3], far.position[i * 3 + 2]), 3);
		});
	});

	it('is a town near houses only', () => {
		const town = getTownMap([box(100, 100, 110, 110)], Size, 1);

		expect(town(115, 105)).toBeGreaterThan(0.5);
		expect(town(170, 105)).toBeLessThan(0.5);
		expect(town(500, 500)).toBe(0);
	});
});
