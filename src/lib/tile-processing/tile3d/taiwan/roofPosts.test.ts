import {getRoofPosts, Point} from "~/lib/tile-processing/tile3d/taiwan/roofPosts";

const area = (ring: Point[]): number => ring.slice(1).reduce((sum, b, i) => sum + ring[i][0] * b[1] - b[0] * ring[i][1], 0);
const centre = (ring: Point[]): Point => [(ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2];
const roof: Point[] = [[0, 0], [12, 0], [12, 6], [0, 6], [0, 0]];

describe('getRoofPosts', () => {
	it('holds a roof at its corners and along a long side, inside the outline', () => {
		const posts = getRoofPosts(roof, [], 1).map(centre);

		expect(posts).toHaveLength(6);
		posts.forEach(([x, z]) => {
			expect(x > 0 && x < 12 && z > 0 && z < 6).toBe(true);
		});
	});

	it('winds the posts like the outline', () => {
		for (const ring of [roof, roof.slice().reverse()]) {
			getRoofPosts(ring, [], 1).forEach(post => expect(Math.sign(area(post))).toBe(Math.sign(area(ring))));
		}
	});

	it('keeps posts off a road under the roof', () => {
		const posts = getRoofPosts(roof, [{points: [[6, -10], [6, 10]], halfWidth: 2}], 1).map(centre);

		expect(posts.length).toBeGreaterThanOrEqual(4);
		posts.forEach(([x]) => expect(Math.abs(x - 6)).toBeGreaterThan(2));
	});

	it('gives nothing where the roof cannot be held', () => {
		expect(getRoofPosts(roof, [{points: [[-10, 3], [20, 3]], halfWidth: 5}], 1)).toEqual([]);
	});
});
