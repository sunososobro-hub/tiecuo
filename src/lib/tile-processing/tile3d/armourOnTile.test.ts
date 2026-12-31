import getArmourOnTile from "~/lib/tile-processing/tile3d/armourOnTile";
import type {ShoreOnTile} from "../../../../mapmoor/shore";
import getMapmoor from "~/lib/mapmoor";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";

// A breakwater of 10 m out into the sea at z > 0 from a basin, on one tile, one unit to a meter (#1069)
const {getShoreOnTile, moveShore} = getMapmoor();
type Point = [number, number];
const outline = (x0: number, z0: number, x1: number, z1: number): ShoreOnTile['ports'][number] =>
	[{points: <Point[]>[[x0, z0], [x1, z0], [x1, z1], [x0, z1]], isHole: false}];
const breakwater = outline(300, 100, 310, 300);
const shore: ShoreOnTile = {water: [], basins: [outline(200, 100, 300, 260)], ports: [breakwater], breakwaters: [breakwater]};
const isOn = (x: number, z: number): boolean => x >= 300 && x <= 310 && z >= 100 && z <= 300;
const coast = {isWater: (x: number, z: number): boolean => z > 100 && !isOn(x, z), getSurface: (): number => 0, getHeight: (x: number, z: number): number => 2};
const place = (
	heights?: (at: Float64Array) => Promise<Float64Array>, drawn: typeof coast['getHeight'] = coast.getHeight
): ReturnType<typeof getArmourOnTile> => getArmourOnTile(shore, [], {...coast, getHeight: drawn}, heights, undefined, 0, 0, 600, 1);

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

	it("should leave out what would lie in the ground as it is drawn, not what lies by a quay", async () => {
		const all = await place();
		// the water of the map over land the heights have high: an island they know nothing of, or a lake
		const high = await place(undefined, (x: number, z: number) => z > 200 ? 150 : 2);

		expect(all.some(({z}) => z > 200)).toBe(true);
		expect(high).toEqual(all.filter(({z}) => z <= 200));
		// the drawn ground at the foot of the wall is as high as the quay: they all stay
		expect(await place(undefined, () => 2.4)).toEqual(all);
	});

	it("should heap the breakwaters and groynes the map has as lines, not the sea walls", async () => {
		const node = (x: number, y: number): {x: number; y: number} => ({x, y});
		const barrier = (barrierKind: string, nodes: {x: number; y: number}[], width?: number): unknown =>
			({type: 'polyline', nodes, descriptor: {type: 'seaBarrier', barrierKind, ...(width ? {width} : {})}});
		const collection = <Pick<VectorFeatureCollection, 'areas' | 'seaBarriers'>><unknown>{areas: [], seaBarriers: [
			barrier('breakwater', [node(100, 400), node(500, 400)], 10),
			barrier('groyne', [node(100, 0), node(100, 150)]),
			barrier('seawall', [node(0, 100), node(600, 100)])
		]};
		const lines = getShoreOnTile(collection);
		const open = {...coast, isWater: (x: number, z: number): boolean => z > 50};
		const pieces = await getArmourOnTile(lines, [], open, undefined, undefined, 0, 0, 600, 1);

		expect(lines.barriers.map(({kind, width}) => [kind, width])).toEqual([['breakwater', 10], ['groyne', undefined]]);
		expect(moveShore(lines, 10, 20).barriers[0].line).toEqual([[110, 420], [510, 420]]);
		expect(getShoreOnTile({areas: []})).not.toHaveProperty('barriers');
		// on the breakwater and on both sides of it, all around open sea; and along the groyne
		expect(pieces.filter(({z}) => Math.abs(z - 400) <= 5).length).toBeGreaterThan(50);
		expect(pieces.filter(({x, z}) => z < 150 && Math.abs(x - 100) <= 2.5).length).toBeGreaterThan(10);
		// not along the sea wall, away from the groyne
		expect(pieces.filter(({x, z}) => z < 120 && Math.abs(x - 100) > 15)).toEqual([]);
	});
});

describe("getArmourFootprint", () => {
	it("should reach as far as the models do, at their size", async () => {
		const {getArmourFootprint} = await import("~/lib/tile-processing/tile3d/armourOnTile");
		const pieces = await place();
		const tetrapod = pieces.find(({instanceType}) => instanceType === 'tetrapod');
		const rock = pieces.find(({instanceType}) => instanceType === 'seaRock');

		expect(getArmourFootprint(tetrapod)).toEqual({x: tetrapod.x, z: tetrapod.z, radius: 0.71 * tetrapod.scale});
		expect(getArmourFootprint(rock).radius).toBeCloseTo(3.24 * rock.scale);
		// a tetrapod of 2 to 3 meters takes about 1 to 1.5 m around it
		pieces.filter(({instanceType}) => instanceType === 'tetrapod').forEach(piece => {
			expect(getArmourFootprint(piece).radius).toBeGreaterThan(1);
			expect(getArmourFootprint(piece).radius).toBeLessThan(1.5);
		});
	});
});
