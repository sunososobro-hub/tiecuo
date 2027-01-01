import {BridgeSegment, buildDecks, DeckIndex, getEdge, PieceFlags} from "~/lib/tile-processing/tile3d/bridges";
import getFootbridges, {getRailSpan} from "~/lib/tile-processing/tile3d/footbridges";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {getFootbridgeRules, getRoadBridgeRules} from "~/app/world/bridgeRules";
import WalkCollision from "./WalkCollision";
import getMapmoor from "~/lib/mapmoor";

const getWaterMap = (projected: any[], isBelowWall?: (x: number, z: number) => boolean): Uint8Array =>
	getMapmoor().getWaterMap({projected, isBelowWall, materialNumbers: ShoreNumbers});

jest.mock('~/resources/config.json', () => ({__esModule: true, default: jest.requireActual('../../resources/config.json')}));

const Rules = {
	clearance: 0.5, overWater: 1.5, overRoad: 4.6, perLayer: 0, slope: 0.1, steepest: 0.35, minLength: 8, minWidth: 2.5, step: 4
};
const Size = 611.4962158203125;
const line = (id: number, points: number[][], descriptor: object = {}): any => ({
	nodes: points.map(([x, y]) => ({x, y})), osmReference: {type: 2, id},
	descriptor: {type: 'path', pathType: 'footway', width: 2, ...descriptor}
});
const Street = {pathType: 'roadway', width: 8};
/** @param raised the lines that are bridges too */
const make = (raised: any[], others: any[] = [], areas: any[] = []): ReturnType<typeof getFootbridges> =>
	getFootbridges(raised.map(l => ({...l, descriptor: {type: 'bridge', bridgeLayer: l.layer ?? 1}})), [...raised, ...others], areas, 1000, 1, Rules);
const deck = (pieces: Float32Array, ground: (x: number) => number = (): number => 2, isLoaded = false): BridgeSegment[] =>
	buildDecks([{x: 0, z: 0, pieces}], ground, Rules, 1, () => isLoaded, Rules);
const top = (segments: BridgeSegment[]): number => Math.max(...segments.map(s => Math.max(s.riseA, s.riseB)));

test('a footbridge leaves both banks, clears the river and is not painted on it any more', () => {
	const bridge = line(1, [[100, 100], [200, 100]]);
	const path = line(2, [[50, 100], [100, 100]]);
	const {pieces, isRaised} = make([bridge], [path, line(3, [[150, 0], [150, 300]], {type: 'waterway', pathType: undefined})]);
	const segments = deck(pieces);
	const index = new DeckIndex(segments);

	expect([bridge, path].map(isRaised)).toEqual([true, false]);
	expect(index.getHeights(100, 100)[0]).toBeCloseTo(2);
	expect(index.getHeights(200, 100)[0]).toBeCloseTo(2);
	expect(Math.max(...index.getHeights(150, 100))).toBeCloseTo(3.5);
});

test('it goes high over a road, low where there is none, and by ramps no steeper than allowed', () => {
	const street = line(9, [[115, 0], [115, 300]], Street);
	const over = deck(make([line(1, [[100, 100], [130, 100]])], [street]).pieces);

	expect(top(over)).toBeGreaterThan(4);
	over.forEach(({ax, bx, ay, by}) => expect(Math.abs(by - ay) / Math.abs(bx - ax)).toBeLessThan(0.351));
	expect(top(deck(make([line(1, [[100, 100], [130, 100]])]).pieces))).toBeCloseTo(0.5);
	// the road runs on a bridge itself, above
	expect(top(deck(make([line(1, [[100, 100], [130, 100]]), {...street, layer: 2}]).pieces))).toBeCloseTo(0.5);
});

test('stairs, roads, their sidewalks, a walk along a road bridge and a culvert stay as they were', () => {
	const road = line(5, [[100, 200], [300, 200]], Street);
	const flat = [
		line(1, [[100, 100], [130, 100]], {pathClass: 'steps'}), road, line(5, road.nodes.map(({x, y}: any) => [x, y]), {side: 'left'}),
		line(2, [[100, 206], [300, 206]]), line(3, [[500, 100], [506, 100]])
	];
	const {pieces, isRaised} = make(flat);

	expect(pieces.length).toBe(0);
	expect(flat.some(isRaised)).toBe(false);
	// two short ones in a row are a long one
	expect(make([line(3, [[500, 100], [506, 100]]), line(4, [[506, 100], [512, 100]])]).pieces.length).toBeGreaterThan(0);
});

test('a boardwalk is on the ground where a path comes in', () => {
	const side = line(7, [[200, 100], [200, 150]]);
	const index = new DeckIndex(deck(make([line(1, [[100, 100], [300, 100]], {surface: 'wood'})], [side]).pieces));

	expect(Math.max(...index.getHeights(200, 100))).toBeCloseTo(2);
	expect(Math.max(...index.getHeights(150, 100))).toBeCloseTo(2.5);
	expect(index.segments.every(({flags}) => flags & PieceFlags.Wood)).toBe(true);
});

test('the outline of a bridge gives its width and is not paved on the water; a square is left alone', () => {
	const pave = (points: number[][]): any => ({descriptor: {type: 'pavement'}, rings: [{nodes: points.map(([x, y]) => ({x, y}))}]});
	const outline = pave([[100, 98], [200, 98], [200, 102], [100, 102]]);
	const square = pave([[100, 98], [200, 98], [200, 130], [100, 130]]);
	const {pieces, isOutline} = make([line(1, [[100, 100], [200, 100]])], [], [outline, square]);

	expect([outline, square].map(isOutline)).toEqual([true, false]);
	expect(pieces[1]).toBeCloseTo(4);
});

test('at the edge of a tile it waits for the next one, and comes down when nothing goes on there', () => {
	const {pieces} = make([line(1, [[900, 100], [1100, 100]])]);
	const getEnd = (segments: BridgeSegment[]): number => Math.max(...new DeckIndex(segments).getHeights(999.9, 100));

	expect(getEnd(deck(pieces))).toBeCloseTo(2.5);
	expect(getEnd(deck(pieces, () => 2, true))).toBeCloseTo(2, 1);
});

test('the edges of a bend meet', () => {
	const segments = deck(make([line(1, [[100, 100], [140, 100], [140, 140]])]).pieces);
	const at = segments.findIndex(({bx, bz}) => bx === 140 && bz === 100);
	const [before, after] = [segments[at], segments[at + 1]];

	expect(getEdge(before, 1)[1]).toEqual(getEdge(after, 1)[0]);
	expect(Math.hypot(...getEdge(before, 1)[1])).toBeCloseTo(1.25 * Math.SQRT2);
});

test('a railing begins where one would fall too deep', () => {
	expect(getRailSpan(0, 0.5, 0.6)).toBeNull();
	expect(getRailSpan(1, 3, 0.6)).toEqual([0, 1]);
	expect(getRailSpan(0, 1.2, 0.6)).toEqual([0.5, 1]);
	expect(getRailSpan(1.2, 0, 0.6)).toEqual([0, 0.5]);
});

test('who walks over the river is on the deck and not in the water below, which is water all the same', () => {
	const corners = [[120, 0], [120, 300], [180, 300], [120, 0], [180, 300], [180, 0]];
	const water = getWaterMap([{
		zIndex: ZIndexMap.Water,
		positionBuffer: new Float32Array(corners.flatMap(([x, z]) => [x, 0, z])),
		normalBuffer: new Float32Array(corners.flatMap(() => [0, 1, 0])),
		uvBuffer: new Float32Array(12).fill(1),
		textureIdBuffer: new Uint8Array(6).fill(ProjectedTextures.Water)
	}]);
	const index = new DeckIndex(deck(make([line(1, [[100, 100], [200, 100]])]).pieces));
	const tile = {position: {x: 0, z: 0}, extrudedMesh: {positions: new Float32Array(0)}, instanceBuffers: new Map(), water};
	const collision = new WalkCollision(() => [tile], Size);
	collision.decks.push((x, z) => index.getHeights(x, z));
	let at = {x: 100, z: 100};
	let feet = 2;

	for (let i = 0; i < 400; i++) {
		at = collision.pushOnFoot(at, at.x + 0.25, 100, feet, 0.3);
		feet = collision.getFloorHeight(at.x, at.z, feet) ?? 2;
	}

	expect(at.x).toBeCloseTo(200);
	expect(collision.isWet(150, 100)).toBe(true);
	expect(collision.isDeep(150, 100)).toBe(true);
	// beside the bridge the river stops them
	expect(collision.pushOnFoot({x: 119, z: 50}, 125, 50, 2, 0.3).x).toBeLessThan(123);
});

test('the address turns them off', () => {
	expect(getFootbridgeRules('?footbridges=0')).toBeNull();
	expect(getFootbridgeRules('?footbridges=1')).toMatchObject({minWidth: 2.5});
	expect(getRoadBridgeRules('?bridges=0')).toBeNull();
	expect(getRoadBridgeRules('')).toMatchObject({minLength: 40});
});
