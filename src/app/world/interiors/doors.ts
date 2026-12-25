import {DoorWidth, WallThickness} from "./openBuilding";
import type {OpenedBuilding} from "./openBuilding";
import {HouseDoorway} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {createRandom} from "../../../street/interior";

// The front doors of the houses one can walk into: shut at first, some of them locked. Only door handles, no breaking
// in and no electronic locks (issue #14). Nothing here tells whether somebody is at home

/** How many of the doors are locked. A guess */
export const LockedShare = 0.6;
/** From the middle of the doorway, meters */
export const DoorReach = 1.9;
/** The leaf of a townhouse made of parts hangs in the middle of its frame, meters behind the shutter */
const PartInset = 0.15;
const SwingTime = 0.45;
const RattleTime = 0.4;
const RattleAngle = 0.035;

/** The townhouses made of parts and the buildings drawn on the map have doors of their own size */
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
	kind: DoorKind, {door, floorHeight}: Pick<OpenedBuilding, 'door' | 'floorHeight'>, scale: number, state: DoorState, isUsable: boolean
): Door {
	const width = (kind === 'part' ? HouseDoorway.right - HouseDoorway.left : DoorWidth) * scale;
	const inset = (kind === 'part' ? PartInset : WallThickness) * scale;
	const {x, z} = door;
	const [inX, inZ] = [door.inX * width, door.inZ * width];
	const [alongX, alongZ] = [-inZ, inX];

	return {
		kind, state, isUsable, x, z, inX, inZ, alongX, alongZ, floorHeight, scale,
		hingeX: x - alongX / 2 + door.inX * inset,
		hingeZ: z - alongZ / 2 + door.inZ * inset
	};
}

/** Presses the handle: opens a door, shuts an open one, or finds it locked */
export function useDoor(state: DoorState): void {
	state.isTried = true;

	if (state.isLocked) {
		state.rattle = RattleTime;
	} else {
		state.isOpen = !state.isOpen;
	}
}

export function describeDoor({isOpen, isTried, isLocked}: DoorState): string {
	if (isOpen) {
		return '關門（E）';
	}

	if (!isTried) {
		return '試門把（E）';
	}

	return isLocked ? '鎖著，打不開（E）' : '開門（E）';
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
