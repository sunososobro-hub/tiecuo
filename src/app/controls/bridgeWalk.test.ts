import type {DeckIndex} from "../../../mapmoor/bridges";
import getMapmoor from "~/lib/mapmoor";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import {createLane, createOwnCar, isOnRoad, place, packRoads, unpackRoads} from "~/lib/game/traffic";
import {startOnRoad} from "~/lib/game/startOnRoad";
import {roadPoints} from "~/lib/game/warp";
import WalkCollision from "~/app/controls/WalkCollision";
import createWorld from "~/app/world/infection/createWorld";
import {stand} from "~/lib/game/infection";
import {finish} from "~/lib/steps";

// The bridges themselves are tested in mapmoor (test/bridges): here, who walks and drives on them
const Rules = {clearance: 5, perLayer: 4, slope: 0.1, minLength: 40};
/** One road bridge, from x 100 to x 300: 5 m up in the middle, over ground at 2 m */
const makeBridge = (): DeckIndex => {
	const {getRoadBridges, buildBridgeDecksInSteps, createDeckIndex} = getMapmoor();
	const line: any = {
		nodes: [{x: 100, y: 100}, {x: 300, y: 100}], osmReference: {type: 2, id: 1},
		descriptor: {type: 'path', pathType: 'roadway', width: 8, bridgeLayer: 1}
	};
	const {pieces} = getRoadBridges({
		map: {bridges: [line], polylines: [line], areas: []}, size: 1000, scale: 1, rules: Rules, materialNumbers: MaterialNumbers
	});

	return createDeckIndex({segments: finish(buildBridgeDecksInSteps({tiles: [{x: 0, z: 0, pieces}], getGround: () => 2, rules: Rules, scale: 1}))});
};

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
	const index = makeBridge();
	const collision = new WalkCollision(() => [], 1000);
	collision.addDecks(() => index);
	const car = {};

	collision.putOnDeck(car, 200, 100, collision.getRoadDeck(200, 100, Math.PI / 2));
	expect(collision.followDeck(car, 201, 100, 2)).toBeCloseTo(7);
});

test('somebody walks up the ramp onto the deck, and under it stays on the ground', () => {
	const index = makeBridge();
	const collision = new WalkCollision(() => [], 1000);
	collision.decks.push((x, z) => index.getHeights(x, z));
	let feet = 2;

	for (let x = 100; x <= 200; x += 0.25) {
		feet = collision.getFloorHeight(x, 100, feet) ?? 2;
	}

	expect(feet).toBeCloseTo(7);
	expect(collision.getFloorHeight(200, 100, 2)).toBeNull();
});

test('what came up the ramp stays up, what is under the bridge stays below (#686)', () => {
	const index = makeBridge();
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
	const index = makeBridge();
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
