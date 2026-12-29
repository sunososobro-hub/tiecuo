import {describe, expect, it, jest} from "@jest/globals";
import DoorBash from "./DoorBash";
import {canBash, createDoorState, DoorHandle} from "../interiors/doors";
import {createShutterState} from "../interiors/shutters";
import {createTurned, createInfection} from "../../../lib/game/infection";
import {woodBursts} from "../../../lib/game/woodBursts";

const handle = (isLocked: boolean, isShutter: boolean = false): DoorHandle => ({
	door: {
		kind: 'part', isUsable: true, x: 0, z: 0, hingeX: 0, hingeZ: 0, alongX: 1, alongZ: 0, inX: 0, inZ: 1, floorHeight: 0, scale: 1,
		state: {...createDoorState(1, true), isLocked}, shutter: isShutter ? createShutterState(false, 0) : undefined
	},
	isShutter, distance: 1, x: 0, z: 0
});

const create = (at: DoorHandle): {bash: DoorBash; sounds: jest.Mock} => {
	const sounds = jest.fn();
	const controls = {
		collision: {findHandle: () => at}, personPosition: {x: 0, y: 0, z: -1}, feetHeight: 0, playDoorSound: sounds, playFight: jest.fn(), playCue: jest.fn()
	};

	return {bash: new DoorBash({place: {controls, getHeight: () => 0}} as any), sounds};
};

const one = (z: number): ReturnType<typeof createTurned> => createTurned({x: 0, z}, 0, 0, 0, () => 0.5);

describe('the dead at a shut door (#810)', () => {
	it('burst a locked one with the player\'s first blow, with wood flying', () => {
		for (const isLocked of [true, false]) {
			const at = handle(isLocked);
			const {bash} = create(at);
			woodBursts.length = 0;

			expect(bash.find()).toBe(at);
			expect(bash.hit(at).isBroken).toBe(true);
			expect(at.door.state.isOpen).toBe(true);
			expect(woodBursts.length).toBe(1);
			expect(bash.find()).toBeNull();
		}
	});

	it('break a roll-up shutter so that it goes up, without wood', () => {
		const at = handle(true, true);
		const {bash, sounds} = create(at);
		woodBursts.length = 0;
		bash.hit(at);

		expect(at.door.shutter.isOpen).toBe(true);
		expect(canBash(at)).toBe(false);
		expect(sounds).toHaveBeenLastCalledWith('shutter_roll');
		expect(woodBursts.length).toBe(0);
	});

	it('are hit by one of one\'s own that they hold up, and only then', () => {
		const at = handle(false);
		const {bash} = create(at);
		const game = createInfection({x: 0, z: 0});
		const walking = one(-1), far = one(-30), held = one(-1);
		walking.goal = held.goal = far.goal = {x: 0, z: 5, left: 3};
		held.pace = far.pace = 0;
		game.turned.push(walking, far);
		far.goal = {x: 0, z: -40, left: 3};

		expect(bash.helped(game, 1)).toEqual([]);
		game.turned.push(held);
		expect(bash.helped(game, 1)).toEqual([{x: 0, z: 0, isBroken: true}]);
	});
});
