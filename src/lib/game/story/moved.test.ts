import MathUtils from "~/lib/math/MathUtils";
import {createSurvivor} from "../hunger";
import {createHealth} from "../health";
import {createStash} from "../stash";
import {Game, readGame, writeGame} from "../save";
import {getDoorstep, getHouseFrame, getHouseMiddle} from "./house";
import {createKnocks} from "./knocks";
import {moveHome} from "./moved";
import {createStory} from "./progress";
import {createStreet} from "./streetDead";
import {getSurvival} from "./survival";

const scenario = getSurvival();
const {outbreak} = scenario;
const old = MathUtils.degrees2meters(24.68841, 120.880045);
const roadblock: any = {barriers: [{x: 1, z: 1, heading: 0, length: 1, width: 3}], cones: [], guards: [], gap: {x: 1, z: 1, heading: 0}, gapWidth: 4};

/** As it was kept while the house stood in the town */
const keep = (home: {x: number; z: number}): Game => ({
	survivor: createSurvivor(), stash: {...createStash(), meals: 3}, arms: {}, homeArms: {}, taken: {}, health: createHealth(), ledger: [] as any,
	home, at: {x: home.x + 300, z: home.z, yaw: 1}, car: {kind: 'car', color: 3, x: home.x + 300, z: home.z, heading: 0}, story: 2000, savedAt: 1,
	survival: {
		progress: createStory(scenario, 5), read: ['weather'], goals: ['phone'], tank: 0.1, knocks: createKnocks(), roadblock,
		street: {...createStreet(), door: 0.2, strays: [{id: 'a', x: home.x, z: home.z}, {id: 'b', isDown: true, guest: 'g'}]}
	}
});

test('a game kept in the old house goes on at the door of the new one, with a car that gets to the shops, and with all one had', () => {
	const game = keep({x: old.x, z: old.y});
	const moved = readGame(writeGame(moveHome(game, outbreak)));
	const middle = getHouseMiddle(getHouseFrame(outbreak.home));
	const door = getDoorstep(outbreak.home);
	const at = MathUtils.meters2degrees(moved.at.x, moved.at.z);

	expect(moved.home.x).toBeCloseTo(middle.x, 3);
	expect(at.lat).toBeCloseTo(door.lat, 7);
	expect(at.lon).toBeCloseTo(door.lon, 7);
	expect(moved.car).toBeUndefined();
	expect(moved.survival.roadblock).toBeUndefined();
	expect(moved.survival.tank).toBe(outbreak.fuel.start);
	expect(moved.survival.street).toMatchObject({door: 1, strays: [{id: 'b', isDown: true}]});
	expect(moved.survival.progress).toEqual(game.survival.progress);
	expect(moved.survival.read).toEqual(['weather']);
	expect(moved.survival.goals).toEqual(['phone']);
	expect(moved.stash.meals).toBe(3);

	// once is enough
	expect(moveHome(moved, outbreak)).toBeNull();
});

test('nothing is done to a game of this house, to one of the other games, or to none', () => {
	const middle = getHouseMiddle(getHouseFrame(outbreak.home));
	const {survival, ...other} = keep({x: old.x, z: old.y});

	expect(moveHome(keep(middle), outbreak)).toBeNull();
	expect(moveHome(other, outbreak)).toBeNull();
	expect(moveHome(null, outbreak)).toBeNull();
});
