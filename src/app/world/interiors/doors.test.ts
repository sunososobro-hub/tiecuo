import {describe, expect, it} from "@jest/globals";
import {createDoor, createDoorState, describeDoor, getDoorRotation, isDoorLocked, LockedShare, moveDoor, useDoor} from "./doors";
import {getPlaceId} from "~/app/world/people/Settlement";

describe('front doors', () => {
	it('are locked in about the wanted share of houses, also of neighbors, and the same every time', () => {
		for (const getId of [(i: number): number => 7000000 + i, (i: number): number => getPlaceId(13485000 + i * 5, 2866000)]) {
			const locked = Array.from({length: 2000}, (_, i) => isDoorLocked(getId(i)));

			expect(locked.filter(Boolean).length / locked.length).toBeCloseTo(LockedShare, 1);
			expect(Array.from({length: 2000}, (_, i) => isDoorLocked(getId(i)))).toEqual(locked);
		}
	});

	it('do not say that they are locked before the handle is tried', () => {
		const [locked, open] = [true, false].map(isLocked => ({...createDoorState(1, true), isLocked}));

		expect(describeDoor(locked)).toBe(describeDoor(open));
		useDoor(locked);
		useDoor(open);
		expect(locked.isOpen).toBe(false);
		expect(open.isOpen).toBe(true);
		expect(describeDoor(locked)).toContain('鎖著');
	});

	it('swing from across the doorway into the room', () => {
		const state = {...createDoorState(1, true), isLocked: false};
		const door = createDoor('map', {door: {x: 0, z: 0, inX: 0, inZ: -1}, floorHeight: 0}, 1, state, true);
		// The free end of the leaf, as the model is turned
		const getEnd = (): number[] => {
			const turn = getDoorRotation(door);

			return [door.hingeX + Math.cos(turn) * 1.4, door.hingeZ - Math.sin(turn) * 1.4];
		};

		expect(getEnd()[0]).toBeCloseTo(0.7);
		expect(getEnd()[1]).toBeCloseTo(-0.2);
		useDoor(state);
		moveDoor(state, 1);
		expect(getEnd()[0]).toBeCloseTo(-0.7);
		expect(getEnd()[1]).toBeCloseTo(-1.6);
	});

	it('stand open where they cannot be used yet', () => {
		expect(createDoorState(1, false)).toMatchObject({isOpen: true, isLocked: false, swing: 1});
	});
});
