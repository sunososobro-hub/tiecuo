import {buildDecks, DeckIndex, getParapetSpans, KerbHeight} from "~/lib/tile-processing/tile3d/bridges";
import getRoadBridges, {isInWater} from "~/lib/tile-processing/tile3d/roadBridges";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {createLane, createOwnCar, isOnRoad, place, packRoads, unpackRoads} from "~/lib/game/traffic";
import {startOnRoad} from "~/lib/game/startOnRoad";
import {roadPoints} from "~/lib/game/warp";
import WalkCollision from "~/app/controls/WalkCollision";
import createWorld from "~/app/world/infection/createWorld";
import {stand} from "~/lib/game/infection";

const Rules = {clearance: 5, perLayer: 4, slope: 0.1, minLength: 40};
const way = (id: number, points: number[][], layer = 1, descriptor: object = {}): any => ({
	nodes: points.map(([x, y]) => ({x, y})),
	osmReference: {type: 2, id},
	descriptor: {type: 'path', pathType: 'roadway', width: 8, bridgeLayer: layer, ...descriptor}
});
const make = (ways: any[], others: any[] = [], areas: any[] = [], size = 1000): ReturnType<typeof getRoadBridges> =>
	getRoadBridges(ways, [...ways, ...others], areas, size, 1, Rules);
const pieces = (ways: any[], size = 1000): Float32Array => make(ways, [], [], size).pieces;
const spot = ({nodes}: any): number[][] => nodes.map(({x, y}: any) => [x, y]);
const flat = (_x?: number): number => 2;
const deck = (tiles: {x: number; z: number; pieces: Float32Array}[], ground: (x: number) => number = flat): DeckIndex =>
	new DeckIndex(buildDecks(tiles, ground, Rules, 1));

test('a deck leaves the ground at its two ends and rises to the clearance between', () => {
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}]);

	expect(index.getHeights(100, 100)[0]).toBeCloseTo(2);
	expect(Math.max(...index.getHeights(200, 100))).toBeCloseTo(7);
	expect(Math.max(...index.getHeights(300, 100))).toBeCloseTo(2);
	expect(index.getHeights(200, 120)).toEqual([]);
});

test('a bridge cut by the edge of a tile is one bridge, and no end while the neighbour is missing', () => {
	const west = {x: 0, z: 0, pieces: pieces([way(1, [[800, 100], [1100, 100]])])};
	const east = {x: 1000, z: 0, pieces: pieces([way(1, [[-200, 100], [100, 100]])])};

	expect(Math.max(...deck([west]).getHeights(999, 100))).toBeCloseTo(7);
	expect(Math.max(...deck([west, east]).getHeights(1000, 100))).toBeCloseTo(7);
	expect(Math.max(...deck([west, east]).getHeights(810, 100))).toBeCloseTo(3);
});

test('over a valley the deck stays level with its ends', () => {
	const valley = (x: number): number => x > 110 && x < 290 ? -20 : 10;
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}], valley);

	expect(Math.max(...index.getHeights(200, 100))).toBeCloseTo(15);
});

test('a culvert stays flat and on the ground, a bridge whose ground is not known waits, and only roads go over', () => {
	const culvert = way(1, [[100, 100], [120, 100]]);
	const flatOne = make([culvert]);

	expect(flatOne.pieces.length).toBe(0);
	expect(flatOne.toGround([culvert])).toEqual([culvert]);
	// it goes on in the next tile: both raise it
	expect(make([way(1, [[990, 100], [1010, 100]])]).pieces.length).toBeGreaterThan(0);
	expect(make([way(1, [[-10, 100], [10, 100]])]).pieces.length).toBeGreaterThan(0);
	expect(deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}], () => null).segments).toEqual([]);
	expect(getRoadBridges([way(1, [[0, 0], [100, 1]])], [], [], 1000, 1, Rules).pieces.length).toBe(0);
});

test('nothing of a raised road stays on the ground but its ends where others go on, nor its sidewalks and its outline', () => {
	const bridge = way(1, [[100, 100], [300, 100]]);
	const walk = way(1, spot(bridge), 1, {pathType: 'footway', width: 12, side: 'right'});
	const [before, railway] = [way(2, [[0, 100], [100, 100]]), way(3, [[100, 200], [300, 200]], 1, {pathType: 'railway'})];
	const area = (type: string, nodes: number[][]): any => ({descriptor: {type}, rings: [{nodes: nodes.map(([x, y]) => ({x, y}))}]});
	const outline = area('pavement', [[98, 93], [302, 93], [302, 107], [98, 107]]);
	const square = area('pavement', [[150, 95], [170, 95], [170, 105], [150, 105]]);
	const water = area('water', [[120, 0], [280, 0], [280, 300], [120, 300]]);
	const {toGround, isOutline, isBelow} = make([bridge, railway], [walk, before], [outline, square, water]);
	const left = toGround([bridge, walk, before, railway]);

	expect(left.map(spot)).toEqual([[[100, 100], [106, 100]], [[100, 100], [106, 100]], spot(before), spot(railway)]);
	expect([outline, square, water].map(isOutline)).toEqual([true, false, false]);
	expect(isBelow({x: 200, y: 102})).toBe(true);
	expect(isBelow({x: 200, y: 110})).toBe(false);
	expect(isInWater({x: 200, y: 102}, [outline, water])).toBe(true);
	expect(isInWater({x: 110, y: 102}, [outline, water])).toBe(false);
});

test('the deck has the lanes of the road and its sidewalk, a step higher', () => {
	const road = way(1, [[100, 100], [300, 100]], 1, {lanesForward: 2, lanesBackward: 1, isRoadwayMarked: true});
	const walk = way(1, spot(road), 1, {pathType: 'footway', width: 12, side: 'right'});
	const index = deck([{x: 0, z: 0, pieces: make([road], [walk]).pieces}]);
	const {paint} = index.segments[0];

	expect(paint).toMatchObject({walkRight: 2, walkLeft: 0, material: ProjectedTextures.AsphaltRoad});
	// see getRoadUV: forward + 9 * backward
	expect(Math.floor(paint.minU / 3) % 81).toBe(2 + 9);
	// x is north and z east: the right of who goes north is east
	expect(index.getHeights(200, 105)[0]).toBeCloseTo(7 + KerbHeight);
	expect(index.getHeights(200, 103)[0]).toBeCloseTo(7);
	expect(index.getHeights(200, 95)).toEqual([]);
});

test('a path beside the road goes up with it and comes down with it', () => {
	const walk = way(2, [[90, 106], [310, 106]], 1, {pathType: 'footway', width: 2});
	const {pieces: both, toGround} = make([way(1, [[100, 100], [300, 100]]), walk]);
	const index = deck([{x: 0, z: 0, pieces: both}]);

	expect(toGround([walk])).toEqual([]);
	expect(index.getHeights(200, 106.5)[0]).toBeCloseTo(7 + KerbHeight);
	expect(index.getHeights(91, 106.5)[0]).toBeLessThan(2.3);
});

test('a path drawn into the lanes lies beside them, and comes back to its place at its ends', () => {
	const walk = way(2, [[100, 102], [300, 102]], 1, {pathType: 'footway', width: 2});
	const index = deck([{x: 0, z: 0, pieces: make([way(1, [[100, 100], [300, 100]]), walk]).pieces}]);
	const paths = index.segments.filter(({paint}) => !paint);

	expect(paths[0].az).toBeLessThan(103);
	expect(paths[paths.length - 1].bz).toBeLessThan(103);
	expect(paths[12].az).toBeCloseTo(105);
	expect(index.getHeights(200, 102)).toHaveLength(1);
});

test('a wide road takes the walk outside its lanes along, also where the map draws it narrow', () => {
	const walk = way(2, [[100, 108], [300, 108]], 1, {pathType: 'footway', width: 2});
	const isUp = (lanes: number): boolean =>
		make([way(1, [[100, 100], [300, 100]], 1, {width: 6, lanesForward: lanes, lanesBackward: lanes}), walk]).isRaised(walk);

	expect([1, 2].map(isUp)).toEqual([false, true]);
});

test('two bridges that meet where a street comes in both come down to it', () => {
	const [west, east, street] = [way(1, [[100, 100], [300, 100]]), way(2, [[300, 100], [500, 100]]), way(3, [[300, 100], [300, 300]], 0)];
	const at = (others: any[]): number => Math.max(...deck([{x: 0, z: 0, pieces: getRoadBridges([west, east], [west, east, ...others], [], 1000, 1, Rules).pieces}])
		.getHeights(300, 100));

	expect(at([])).toBeCloseTo(7);
	expect(at([street])).toBeCloseTo(2);
});

test('every arm of a big interchange reaches the ground, and between hills the deck goes straight', () => {
	const spine = way(1, Array.from({length: 31}, (_, i) => [i * 30 + 20, 500]));
	const arms = Array.from({length: 29}, (_, i) => way(i + 2, [[i * 30 + 50, 500], [i * 30 + 50, i % 2 ? 300 : 700]]));
	const index = deck([{x: 0, z: 0, pieces: pieces([spine, ...arms])}]);

	arms.forEach(({nodes: [, {x, y}]}) => expect(index.getHeights(x, y)[0]).toBeCloseTo(2));

	const slope = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [500, 100]])])}], x => x < 101 ? 0 : x > 499 ? 40 : -30);

	expect(slope.getHeights(300, 100)[0]).toBeCloseTo(25, 0);
});

test('traffic of a bridge goes by its own deck, not by the one that crosses it', () => {
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 300], [500, 300]]), way(2, [[300, 100], [300, 500]], 2)])}]);

	expect(index.getAlong(300, 302, Math.PI / 2)).toBeCloseTo(7);
	expect(index.getAlong(302, 300, 0)).toBeCloseTo(11);
	expect(index.getAlong(302, 300, Math.PI)).toBeCloseTo(11);
	expect(index.getAlong(700, 300, 0)).toBeNull();
});

test('the game knows which roads are up: nobody is put down or kept off below them', () => {
	const road = {points: [[0, 0], [100, 0]] as [number, number][], half: 4, oneway: true, rank: 1};
	const roads = unpackRoads(packRoads([{...road, isBridge: true}, {...road, oneway: false}]));

	expect(roads.map(({isBridge, oneway}) => [!!isBridge, oneway])).toEqual([[true, true], [false, false]]);
	expect(roads.map(one => isOnRoad([one], 50, 1))).toEqual([false, true]);

	const [bridge, street] = roads.map(one => createLane(one, 1));

	const car = {...createOwnCar(1), s: 50};
	const narrow = {...bridge, road: {...bridge.road, half: 1}};

	// between the railings
	expect(place(narrow, car, 1, false).z).toBeCloseTo(0);
	expect(place({...narrow, road: {...narrow.road, isBridge: false}}, car, 1, false).z).toBeCloseTo(0.5);
	expect(startOnRoad([bridge], 50, 1, 1)).toBeNull();
	expect(startOnRoad([street], 50, 1, 1)).not.toBeNull();
	expect(roadPoints([bridge], 1)).toEqual([]);
	expect(roadPoints([street], 1).length).toBeGreaterThan(0);
});

test('a car taken over up on the bridge stays there', () => {
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}]);
	const collision = new WalkCollision(() => [], 1000);
	collision.addDecks(() => index);
	const car = {};

	collision.putOnDeck(car, 200, 100, collision.getRoadDeck(200, 100, Math.PI / 2));
	expect(collision.followDeck(car, 201, 100, 2)).toBeCloseTo(7);
});

test('somebody walks up the ramp onto the deck, and under it stays on the ground', () => {
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}]);
	const collision = new WalkCollision(() => [], 1000);
	collision.decks.push((x, z) => index.getHeights(x, z));
	let feet = 2;

	for (let x = 100; x <= 200; x += 0.25) {
		feet = collision.getFloorHeight(x, 100, feet) ?? 2;
	}

	expect(feet).toBeCloseTo(7);
	expect(collision.getFloorHeight(200, 100, 2)).toBeNull();
});

test('no parapet stands on the roadway of a deck that forks off', () => {
	const fork = [way(1, [[100, 100], [200, 100], [300, 100]]), way(2, [[200, 100], [300, 150]])];
	const index = deck([{x: 0, z: 0, pieces: pieces(fork)}]);
	let checked = 0;

	for (const segment of index.segments) {
		const {ax, az, bx, bz, half} = segment;
		const length = Math.hypot(bx - ax, bz - az);

		for (const side of [1, -1]) {
			for (const [from, to] of getParapetSpans(index, segment, side, 1)) {
				for (let t = from; t <= to; t += 0.01) {
					const x = ax + (bx - ax) * t - (bz - az) / length * half * side;
					const z = az + (bz - az) * t + (bx - ax) / length * half * side;

					expect(index.getHeights(x, z, segment, 0.5)).toEqual([]);
					checked++;
				}
			}
		}
	}

	expect(checked).toBeGreaterThan(1000);
});

test('what came up the ramp stays up, what is under the bridge stays below (#686)', () => {
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}]);
	const collision = new WalkCollision(() => [], 1000);
	collision.decks.push((x, z) => index.getHeights(x, z));
	const [car, under] = [{}, {}];
	let height = 2;

	for (let x = 100; x <= 200; x += 0.5) {
		height = collision.followDeck(car, x, 100, 2);
	}

	expect(height).toBeCloseTo(7);
	expect(collision.followDeck(under, 200, 100, 2)).toBe(2);
	expect(collision.followDeck(under, 201, 100, 2)).toBe(2);
	// put somewhere else at once, they start on the ground there
	expect(collision.followDeck(car, 250, 100, 2)).toBe(2);
});

test('with no bridges, everything stands on the ground', () => {
	const collision = new WalkCollision(() => [], 1000);

	expect(collision.followDeck({}, 5, 5, 3)).toBe(3);
	expect(collision.getDeckHeight(5, 5, 3)).toBeNull();
	// a wheel far below the middle on a steep road still stands on the ground
	expect(collision.getWheelHeight(5, 5, 9, 3)).toBe(3);
});

test('the dead walk up the ramp and go on over the water, one in the street below does not (#686)', () => {
	const index = deck([{x: 0, z: 0, pieces: pieces([way(1, [[100, 100], [300, 100]])])}]);
	const collision = new WalkCollision(() => [], 1000);
	collision.decks.push((x, z) => index.getHeights(x, z));
	collision.isDeep = (x: number): boolean => x > 130 && x < 270;
	const world = createWorld(collision, () => 2, 1);
	const one: {x: number; z: number; stands?: number} = {x: 100, z: 100};

	for (let i = 0; i < 400; i++) {
		const to = world.push(one, one.x + 0.25, one.z, 0.3);
		Object.assign(one, to);
		stand(one, world);
	}

	expect(one.x).toBeCloseTo(200);
	expect(one.stands).toBeCloseTo(7);
	expect(world.allows(one.x, one.z, one.stands)).toBe(true);
	expect(world.allows(200, 100)).toBe(false);
});
