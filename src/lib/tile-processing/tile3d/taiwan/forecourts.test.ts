import getForecourtRule, {ForecourtBuilding} from "~/lib/tile-processing/tile3d/taiwan/forecourts";
import getPaving, {Forecourt, Point} from "~/lib/tile-processing/tile3d/taiwan/sidewalks";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";

const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
const at = (building: number, roadClass: string = 'secondary'): Forecourt =>
	({x: 40, z: 103, nx: 0, nz: 1, depth: 6, roadClass, building});
const big = (kind: string, more: Partial<ForecourtBuilding> = {}): ForecourtBuilding => ({outline: box(20, 109, 70, 130), kind, ...more});
const small = (kind: string): ForecourtBuilding => ({outline: box(20, 109, 25, 121), kind});
const tiled = (buildings: ForecourtBuilding[], roadClass?: string): boolean =>
	getForecourtRule(buildings, [], [])(at(0, roadClass));

test('large commercial and public buildings get paving stones, houses and unknown ones concrete', () => {
	for (const kind of ['commercial', 'office', 'retail', 'government', 'school']) {
		expect(tiled([big(kind)])).toBe(true);
	}

	for (const kind of ['apartments', 'house', 'yes', 'industrial', undefined]) {
		expect(tiled([big(kind)])).toBe(false);
	}

	expect(tiled([small('retail')])).toBe(false);
	expect(getForecourtRule([], [], [])(at(-1))).toBe(false);
});

test('the object itself counts first, then what lies beside, then the block', () => {
	const walk: Point[] = [[0, 106], [100, 106]];

	expect(getForecourtRule([big('commercial', {own: 'concrete'})], [walk], [])(at(0))).toBe(false);
	expect(tiled([big('house', {own: 'paving_stones'})])).toBe(true);
	expect(getForecourtRule([small('house')], [walk], [])(at(0))).toBe(true);
	expect(getForecourtRule([small('house')], [], [box(30, 101, 50, 108)])(at(0))).toBe(true);
	// A path to the door does not count
	expect(getForecourtRule([small('house')], [[[40, 90], [40, 120]]], [])(at(0))).toBe(false);
	// A small house among offices, and a shop block among flats
	expect(tiled([small('house'), {outline: box(30, 90, 80, 140), kind: 'office'}])).toBe(true);
	expect(tiled([big('retail'), {outline: box(0, 140, 80, 180), kind: 'apartments'}])).toBe(false);
});

test('the paving has stones before the offices and concrete before the houses', () => {
	const road = {points: <Point[]>[[0, 100], [400, 100]], halfWidth: 3, roadClass: 'secondary', id: 1};
	const buildings = [{outline: box(20, 109, 80, 130), kind: 'office'}, {outline: box(250, 109, 310, 121), kind: 'house'}];
	const {yards, tiled: stones} = getPaving(
		[road], buildings.map(b => b.outline), [], 600, () => false, getForecourtRule(buildings, [], [])
	);
	const covers = (outlines: Point[][], x: number): boolean => outlines.some(o => isInsidePolygon(x, 107, o));

	expect([covers(stones, 50), covers(yards, 50), covers(stones, 280), covers(yards, 280)]).toEqual([true, false, false, true]);
});
