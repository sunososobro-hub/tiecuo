import getArmourOnTile from "~/lib/tile-processing/tile3d/armourOnTile";
import {ShoreOnTile} from "~/lib/tile-processing/tile3d/coastSource";

// A breakwater of 10 m out into the sea at z > 0 from a basin, on one tile, one unit to a meter (#1069)
type Point = [number, number];
const outline = (x0: number, z0: number, x1: number, z1: number): ShoreOnTile['ports'][number] =>
	[{points: <Point[]>[[x0, z0], [x1, z0], [x1, z1], [x0, z1]], isHole: false}];
const breakwater = outline(300, 100, 310, 300);
const shore: ShoreOnTile = {water: [], basins: [outline(200, 100, 300, 260)], ports: [breakwater], breakwaters: [breakwater]};
const isOn = (x: number, z: number): boolean => x >= 300 && x <= 310 && z >= 100 && z <= 300;
const coast = {isWater: (x: number, z: number): boolean => z > 100 && !isOn(x, z), getSurface: (): number => 0};
const place = (heights?: (at: Float64Array) => Promise<Float64Array>): ReturnType<typeof getArmourOnTile> =>
	getArmourOnTile(shore, [], coast, heights, undefined, 0, 0, 600, 1);

describe("armourOnTile", () => {
	it("should give tetrapods and rocks as instances of the tile", async () => {
		const pieces = await place();

		expect(pieces.length).toBeGreaterThan(50);
		expect(new Set(pieces.map(({instanceType}) => instanceType))).toEqual(new Set(['tetrapod', 'seaRock']));
		expect(pieces.every(({x, z}) => x >= 0 && x < 600 && z >= 0 && z < 600)).toBe(true);
	});

	it("should lie on the ground where the survey has it above the water, never over the top", async () => {
		const low = await place(async at => new Float64Array(at.length / 2).fill(-3));
		// a heap or sand against the south half of the wall
		const high = await place(async at => new Float64Array(at.length / 2).map((_, i) => at[i * 2 + 1] < 200 ? 1.5 : -3));

		expect(low).toEqual(await place());
		expect(high.length).toBe(low.length);
		expect(high.filter((piece, i) => piece.y > low[i].y).length).toBeGreaterThan(low.filter(({z}) => z < 200).length / 2);
		high.forEach((piece, i) => {
			expect(piece.y).toBeGreaterThanOrEqual(low[i].y);
			expect(piece.z < 200 || piece.y === low[i].y).toBe(true);
			expect(piece.y).toBeLessThan(2);
		});
	});
});
