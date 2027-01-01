import type {DoorState} from "./doors";

// The roll-up shutters of the townhouses made of parts (#223): the whole front of the ground floor opens, and it is
// the only way in (#1203: no small door in a shutter). Sizes in meters

/** Half the width of the opening */
export const ShutterHalf = 1.85;
/** How far the curtain goes up: all of it but the bar at its lower edge (meshmoor tools/house/shutter_split.py) */
export const ShutterRise = 2.35;
/** Above this nothing of the curtain is seen: it is in its box. Meters over the floor */
export const ShutterBox = 2.62;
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
	/** Where it hangs while nobody has touched it: only the half open one is not down */
	rest: number;
	/** sRGB, 0xRRGGBB */
	color: number;
	/** Beaten out of its rails (#1148): it hangs askew where it is */
	isTorn?: boolean;
}

/** @param isHalf left half open: nobody locked it */
export function createShutterState(isHalf: boolean, color: number): ShutterState {
	const rest = isHalf ? HalfLift : 0;

	return {isOpen: false, lift: rest, rattle: 0, rest, color};
}

/** Of a corner of the curtain, meters over the floor: above the box there is nothing of it, it has rolled up in there */
export const liftCorner = (y: number, lift: number): number => Math.min(ShutterBox, y + lift * ShutterRise);

/** Shaking moves it by a finger's width */
export const getShownLift = ({lift, rattle}: ShutterState): number => lift + (rattle > 0 ? Math.abs(Math.sin(rattle * 42)) * 0.012 : 0);

/** How far one side of a torn one hangs below the other, meters up for each meter along: both ends are still over a bent head */
export const TornSlope = 0.16;
/** And how far its lower edge was pushed in, meters for each meter down */
export const TornLean = 0.14;

/** High enough to walk through */
export const isRaised = ({lift}: ShutterState): boolean => lift >= PassLift;

/** Off the ground, or on its way */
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
