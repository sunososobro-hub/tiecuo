import {isStandable, landFar, pickTarget, Rest, stageChase, towards, WarpRules, WarpWorld} from "./warp";
import {applyTuning, Tuning} from "./tuning";

const open: WarpWorld = {scale: 1, allows: () => true, push: (_, x, z) => ({x, z}), canSee: () => true};
const apart = (a: {x: number; z: number}, b: {x: number; z: number}): number => Math.hypot(a.x - b.x, a.z - b.z);
const centre = (cell: number): {x: number; z: number} => ({x: cell * 250, z: 0});

afterEach(() => applyTuning());

describe('where to', () => {
	it('a chase going on in person, when it is not right here', () => {
		const chase = {cell: 2, at: {x: 70, z: 0}};

		expect(pickTarget({x: 0, z: 0}, chase, {live: [1, 1, 1], dead: [0, 0, 1]}, centre, 1)).toEqual({...chase, isChase: true});
		expect(pickTarget({x: 60, z: 0}, chase, {live: [1, 1, 1], dead: [0, 0, 1]}, centre, 1).at).toEqual(centre(2));
	});

	it('else the nearest cell with both, but not the one the player is in', () => {
		const count = {live: [5, 0, 5, 5], dead: [1, 9, 0, 1]};

		expect(pickTarget({x: 0, z: 0}, null, count, centre, 1)).toEqual({cell: 3, at: centre(3), isChase: true});
	});

	it('else somebody alive a way off, or any at all, or nowhere', () => {
		expect(pickTarget({x: 0, z: 0}, null, {live: [5, 5, 5], dead: [0, 3, 0]}, centre, 1).cell).toBe(1);
		expect(pickTarget({x: 0, z: 0}, null, {live: [5, 0, 5], dead: [0, 0, 0]}, centre, 1)).toEqual({cell: 2, at: centre(2), isChase: false});
		expect(pickTarget({x: 0, z: 0}, null, {live: [5], dead: [0]}, centre, 1).cell).toBe(0);
		expect(pickTarget({x: 0, z: 0}, null, {live: [0], dead: [3]}, centre, 1)).toBeNull();
	});
});

describe('where to stand', () => {
	it('not under a roof, in a wall or shut in', () => {
		expect(isStandable({x: 0, z: 0}, open)).toBe(true);
		expect(isStandable({x: 0, z: 0}, {...open, allows: () => false})).toBe(false);
		expect(isStandable({x: 0, z: 0}, {...open, push: (_, x, z) => ({x: x + 1, z})})).toBe(false);
		expect(isStandable({x: 0, z: 0}, {...open, canSee: () => false})).toBe(false);
	});

	it('beside a chase: the quarry 30 metres off or more, the other between', () => {
		const stage = stageChase({x: 0, z: 0}, [], open);

		expect(apart(stage.land, stage.prey)).toBeGreaterThanOrEqual(30);
		expect(apart(stage.land, stage.chaser) + apart(stage.chaser, stage.prey)).toBeCloseTo(WarpRules.prey);
		expect(stageChase({x: 0, z: 0}, [], {...open, allows: () => false})).toBeNull();
	});

	it('with no chase: on a road 150 to 200 metres from the quarry, else off it', () => {
		const prey = {x: 1000, z: 0};
		const roads = [{x: 990, z: 0}, {x: 700, z: 0}, {x: 830, z: 0}];

		expect(landFar({x: 0, z: 0}, prey, roads, open)).toEqual({x: 830, z: 0});

		const off = landFar({x: 0, z: 0}, prey, [], open);
		expect(apart(off, prey)).toBeGreaterThanOrEqual(Tuning.game.jumpNear);
		expect(apart(off, prey)).toBeLessThanOrEqual(Tuning.game.jumpFar);
		expect(towards({x: 0, z: 0}, prey, 175, 1)).toEqual({x: 825, z: 0});
	});
});

it('one jump a minute, and at once again after a find', () => {
	const rest = new Rest();
	expect(rest.left).toBe(0);
	rest.start();
	expect(rest.left).toBe(60);
	rest.pass(59);
	expect(rest.left).toBe(1);
	rest.pass(5);
	expect(rest.left).toBe(0);
	applyTuning({game: {jumpRest: 30}});
	rest.start();
	expect(rest.left).toBe(30);
	rest.clear();
	expect(rest.left).toBe(0);
});
