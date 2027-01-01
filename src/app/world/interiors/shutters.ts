import type {DoorState} from "./doors";

// The roll-up shutters of the townhouses made of parts (#223): the whole front of the ground floor opens. The small
// door in most of them goes up with the shutter it sits in, so it is shut before the shutter moves. Sizes in meters

/** Half the width of the opening */
export const ShutterHalf = 1.85;
/** How far the curtain goes up: all of it but the bar at its lower edge (meshmoor tools/house/shutter_split.py) */
export const ShutterRise = 2.35;
/** Above this nothing of the curtain is seen: it is in its box. Meters over the floor */
export const ShutterBox = 2.62;
/** Along the front, from the middle: where the hand is put to a shutter with a door in it */
export const ShutterHandle = 0.65;
/** From this much on a person fits under it */
export const PassLift = 0.76;
/** The shutter of a shop that somebody left half open */
export const HalfLift = 0.36;
const RiseTime = 2.6;
const FallTime = 2;
const RattleTime = 0.45;

export interface ShutterState {
	isOpen: boolean;
	/** From 0, down, to 1, up: follows isOpen */
	lift: number;
	/** Seconds that a locked one goes on shaking */
	rattle: number;
	/** There is a small door in it */
	hasDoor: boolean;
	/** Where it hangs while nobody has touched it: only the half open one is not down */
	rest: number;
	/** sRGB, 0xRRGGBB */
	color: number;
}

/** @param isHalf left half open: nobody locked it, and there is no small door in it */
export function createShutterState(isHalf: boolean, color: number): ShutterState {
	const rest = isHalf ? HalfLift : 0;

	return {isOpen: false, lift: rest, rattle: 0, hasDoor: !isHalf, rest, color};
}

/** Of a corner of the curtain or its small door, meters over the floor: above the box there is nothing of it, it has rolled up in there */
export const liftCorner = (y: number, lift: number): number => Math.min(ShutterBox, y + lift * ShutterRise);

/** Shaking moves it by a finger's width */
export const getShownLift = ({lift, rattle}: ShutterState): number => lift + (rattle > 0 ? Math.abs(Math.sin(rattle * 42)) * 0.012 : 0);

/** High enough to walk through */
export const isRaised = ({lift}: ShutterState): boolean => lift >= PassLift;

/** Off the ground: the small door cannot be used, it is up there too */
export const isMoving = ({lift, isOpen}: ShutterState): boolean => lift > 0 || isOpen;

/** Pulls it up or down, or finds it locked. Says what it sounds like */
export function useShutter(shutter: ShutterState, door: DoorState): 'roll' | 'rattle' {
	door.isTried = true;

	if (door.isLocked && !isMoving(shutter)) {
		shutter.rattle = RattleTime;

		return 'rattle';
	}

	shutter.isOpen = !shutter.isOpen;
	shutter.rest = 0;
	// it takes the small door along
	door.isOpen = false;

	return 'roll';
}

export function describeShutter(shutter: ShutterState, {isTried, isLocked}: DoorState): string {
	if (shutter.isOpen) {
		return '拉下鐵捲門';
	}

	return isLocked && isTried && !isMoving(shutter) ? '鐵捲門鎖著' : '拉開鐵捲門';
}

/** @param isBlocked somebody stands under it: it does not come down on them */
export function moveShutter(shutter: ShutterState, door: DoorState, deltaTime: number, isBlocked: boolean): void {
	shutter.rattle = Math.max(0, shutter.rattle - deltaTime);

	if (shutter.isOpen) {
		if (door.swing === 0) {
			shutter.lift = Math.min(1, shutter.lift + deltaTime / RiseTime);
		}
	} else {
		const lowest = isBlocked && isRaised(shutter) ? PassLift : shutter.rest;

		shutter.lift = Math.max(lowest, shutter.lift - deltaTime / FallTime);
	}
}
