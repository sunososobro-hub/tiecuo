import {DoorWidth, WallThickness} from "./openBuilding";
import type {OpenedBuilding} from "./openBuilding";
import {HouseDoorway} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {createRandom} from "../../../street/interior";
import {isRaised, ShutterHalf, ShutterState} from "./shutters";

// The front doors of the houses one can walk into: shut at first, some of them locked. Only door handles, no breaking
// in and no electronic locks (issue #14). Nothing here tells whether somebody is at home

/** How many of the doors are locked. A guess */
export const LockedShare = 0.6;
/** From the middle of the doorway, meters */
export const DoorReach = 1.9;
/** Where the way in of a townhouse made of parts is measured from, meters behind the shutter */
const PartInset = 0.15;
const SwingTime = 0.45;
const RattleTime = 0.4;
const RattleAngle = 0.035;

/** The townhouses made of parts have a shutter, the buildings drawn on the map a door */
export type DoorKind = 'part' | 'map';

/** What is remembered of a door, also after its tile is gone */
export interface DoorState {
	isLocked: boolean;
	isOpen: boolean;
	/** The handle was tried already */
	isTried: boolean;
	/** From 0, shut, to 1, open: follows isOpen */
	swing: number;
	/** Seconds that a locked door goes on shaking */
	rattle: number;
	/** Beaten in: there is nothing left to shut until it is mended (#1148) */
	isBroken?: boolean;
	/** How often one of the dead has thrown itself against it (#810) */
	bashes?: number;
}

/** In the coordinates of its tile */
export interface Door {
	kind: DoorKind;
	state: DoorState;
	/** Outside the trial area doors stand open and stay so */
	isUsable: boolean;
	/** The middle of the doorway */
	x: number;
	z: number;
	hingeX: number;
	hingeZ: number;
	/** From the hinge along the shut leaf, as long as the leaf */
	alongX: number;
	alongZ: number;
	/** From the hinge along the open leaf, as long as the leaf */
	inX: number;
	inZ: number;
	floorHeight: number;
	scale: number;
	/** The roll-up shutter that shuts the way in, instead of a leaf */
	shutter?: ShutterState;
	/** Between two rooms, not the front door of anybody */
	isInner?: boolean;
	/** Whose door it is, as the book of households knows the building (Settlement) */
	houseId?: number;
}

/** What a hand can be put to: a door or a shutter. How far it is, in meters */
export interface DoorHandle {
	door: Door;
	isShutter: boolean;
	distance: number;
	/** Where the door is, map units; told by whoever looked for it */
	x?: number;
	z?: number;
}

/** The same house is locked every time */
export function isDoorLocked(id: number): boolean {
	// the first numbers of neighboring seeds are alike, so the id is mixed before
	const mixed = Math.imul((id % 2 ** 32) ^ (id / 2 ** 32), 0x9E3779B1) >>> 0;

	return createRandom(mixed % 2147483646 + 1)() < LockedShare;
}

export function createDoorState(id: number, isUsable: boolean): DoorState {
	return {isLocked: isUsable && isDoorLocked(id), isOpen: !isUsable, isTried: false, swing: isUsable ? 0 : 1, rattle: 0};
}

export function createDoor(
	kind: DoorKind, {door, floorHeight}: Pick<OpenedBuilding, 'door' | 'floorHeight'>, scale: number, state: DoorState,
	isUsable: boolean, shutter?: ShutterState
): Door {
	const width = (kind === 'part' ? HouseDoorway.right - HouseDoorway.left : DoorWidth) * scale;
	const inset = (kind === 'part' ? PartInset : WallThickness) * scale;
	const {x, z} = door;
	const [inX, inZ] = [door.inX * width, door.inZ * width];
	const [alongX, alongZ] = [-inZ, inX];

	return {
		kind, state, isUsable, shutter, x, z, inX, inZ, alongX, alongZ, floorHeight, scale,
		hingeX: x - alongX / 2 + door.inX * inset,
		hingeZ: z - alongZ / 2 + door.inZ * inset
	};
}

/** An inside wall and its doorway: `Partition` of housePlan.ts, map units */
export interface InnerDoorway {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	from: number;
	to: number;
}

/** A door in the doorway of an inside wall (#1148): it opens away from the front door. Those doorways have none by themselves */
export function createInnerDoor(
	{ax, az, bx, bz, from, to}: InnerDoorway, front: OpenedBuilding['door'], floorHeight: number, scale: number, state: DoorState
): Door {
	const length = Math.hypot(bx - ax, bz - az);
	const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
	const middle = (from + to) / 2;
	const [x, z] = [ax + dx * middle, az + dz * middle];
	const side = (x - front.x) * -dz + (z - front.z) * dx > 0 ? 1 : -1;
	const width = to - from;
	const [inX, inZ] = [-dz * side * width, dx * side * width];
	const [alongX, alongZ] = [-inZ, inX];

	return {
		kind: 'part', isInner: true, state, isUsable: true, x, z, inX, inZ, alongX, alongZ, floorHeight, scale,
		hingeX: x - alongX / 2, hingeZ: z - alongZ / 2
	};
}

/** Of a point in the coordinates of the tile, in meters: along the front from the middle of the shutter, to the right as seen from the street, and into the house */
export function getShutterPlace({x, z, alongX, alongZ, inX, inZ, scale}: Door, px: number, pz: number): {along: number; depth: number} {
	const width = Math.hypot(alongX, alongZ) * scale;
	const [dx, dz] = [px - x, pz - z];

	return {
		along: (dx * alongX + dz * alongZ) / width + (HouseDoorway.left + HouseDoorway.right) / 2,
		depth: (dx * inX + dz * inZ) / width
	};
}

/** Where the middle of the shutter is, on the floor at the front of it, and its turn around the vertical: its model runs along +x, the street before it at +z */
export function getShutterPose({x, z, alongX, alongZ}: Door): {x: number; z: number; turn: number} {
	const {left, right} = HouseDoorway;
	const share = -(left + right) / 2 / (right - left);

	return {x: x + alongX * share, z: z + alongZ * share, turn: Math.atan2(-alongZ, alongX)};
}

/** The door, or the shutter of the whole front: from a point in the coordinates of the tile */
export function getHandle(door: Door, x: number, z: number): DoorHandle {
	if (!door.shutter) {
		return {door, isShutter: false, distance: Math.hypot(door.x - x, door.z - z) / door.scale};
	}

	const {along, depth} = getShutterPlace(door, x, z);

	// Taken hold of anywhere along it
	return {door, isShutter: true, distance: Math.hypot(Math.max(0, Math.abs(along) - (ShutterHalf - 0.3)), depth)};
}

/** A person at this point would have the shutter on the head */
export function isUnderShutter(door: Door, x: number, z: number): boolean {
	const {along, depth} = getShutterPlace(door, x, z);

	return Math.abs(along) < ShutterHalf + 0.3 && Math.abs(depth - 0.1) < 0.6;
}

/** One can go in or out without touching a handle */
export const isWayOpen = ({state, shutter}: Door): boolean => shutter ? isRaised(shutter) : state.isOpen;

/** Presses the handle: opens a door, shuts an open one, or finds it locked */
export function useDoor(state: DoorState): void {
	state.isTried = true;

	if (state.isLocked) {
		state.rattle = RattleTime;
	} else {
		state.isOpen = !state.isOpen;
	}
}

/** So often a locked door has to be hit before it gives way; one that is not locked gives way at once (#810) */
export const LockedBashes = 3;

/** Shut, so there is something to throw oneself against */
export const canBash = ({door: {state, shutter}, isShutter}: DoorHandle): boolean => (
	isShutter ? !shutter.isOpen && !isRaised(shutter) : !state.isOpen
);

/** One of the dead throws itself against it: it shakes, and in the end it is open for good. True when this blow did that. `isForced`: the player's own blow (#858) */
export function bashDoor({door: {state, shutter}, isShutter}: DoorHandle, isForced: boolean = false): boolean {
	state.isTried = true;
	state.bashes = (state.bashes ?? 0) + 1;

	const target = isShutter ? shutter : state;
	target.rattle = RattleTime;

	if (!isForced && state.isLocked && state.bashes < LockedBashes) {
		return false;
	}

	state.isLocked = false;

	if (isShutter) {
		shutter.isOpen = true;
		shutter.rest = 0;
		state.isOpen = false;
	} else {
		state.isOpen = true;
	}

	return true;
}

export function describeDoor({isOpen, isTried, isLocked}: DoorState): string {
	if (isOpen) {
		return '關門';
	}

	if (!isTried) {
		return '試門把';
	}

	return isLocked ? '鎖著，打不開' : '開門';
}

export function moveDoor(state: DoorState, deltaTime: number): void {
	const step = deltaTime / SwingTime;

	state.swing = state.isOpen ? Math.min(1, state.swing + step) : Math.max(0, state.swing - step);
	state.rattle = Math.max(0, state.rattle - deltaTime);
}

/** Turn of the leaf around the vertical; the model runs from its hinge along +x */
export function getDoorRotation({alongX, alongZ, inX, inZ, state: {swing, rattle}}: Door): number {
	const angle = swing * Math.PI / 2 + (rattle > 0 ? Math.abs(Math.sin(rattle * 40)) * RattleAngle : 0);
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];

	return Math.atan2(-(alongZ * cos + inZ * sin), alongX * cos + inX * sin);
}
