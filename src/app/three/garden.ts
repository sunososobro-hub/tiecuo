import {device} from "~/app/device";
import {isPhone} from "~/app/three/engineChoice";
import type {Door} from "~/app/three/gardenDoor";
import createGardenRecord from "~/app/three/gardenRecord";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import ControlsSystem from "~/app/systems/ControlsSystem";
import {getIslandFloor} from "~/app/terrain/islandLand";
import gameHud from "~/app/gameHud";
import {isIslandShown} from "~/lib/scenery/island";
import {isSnorkelPlace, SnorkelConfig} from "~/lib/scenery/snorkel";

// With WebGPU one who goes under water off the reef is in the garden of abyssal-garden/ (#1118). It is made
// ready as one comes down to the water, and let go of again far from it (gardenDoor.ts). Until it is ready, everywhere
// else, and once it has failed, there is the water of reef/reef.ts. A phone with little memory only gets it ready once one
// is under, and lets go of it on the way out of the water; one on which it took the page down never gets it again

/** Seconds between two looks at how far the water is */
const Look = 0.5;
/** Meters of water in which one can go under */
const Deep = 1;
/** Meters one has to come nearer: the island is entered on a quay, and whoever goes inland from there needs no garden */
const Nearer = 2;

/** Once for each time the eyes go under, as soon as it is ready: that may be in the middle of a dive */
export function createDive(enter: () => Promise<void>): (isUnder: boolean, isReady: boolean) => void {
	let isArmed = true;
	let isAway = false;

	return (isUnder: boolean, isReady: boolean): void => {
		if (!isUnder) {
			isArmed = true;
		} else if (isReady && isArmed && !isAway) {
			isArmed = false;
			isAway = true;
			enter().catch(error => console.error('garden:', error)).then(() => {
				isAway = false;
			});
		}
	};
}

function getStorage(): Storage | null {
	try {
		return window.localStorage;
	} catch (e) {
		// not allowed
		return null;
	}
}

/** Meters to the nearest water one can go under in, looked for in rings; Infinity beyond `reach` */
export function getWaterDistance(x: number, z: number, reach: number, isDeep: (x: number, z: number) => boolean): number {
	for (let r = 0; r <= reach; r += r < 20 ? 1 : r * 0.1) {
		for (let i = 0; i < 24; i++) {
			const angle = i / 12 * Math.PI;

			if (isDeep(x + Math.cos(angle) * r, z + Math.sin(angle) * r)) {
				return r;
			}
		}
	}

	return Infinity;
}

/** What to do about the garden at each distance from the water */
export function createShore(near: number, far: number): (distance: number) => 'prepare' | 'release' | null {
	let farthest = 0;

	return (distance: number): 'prepare' | 'release' | null => {
		farthest = Math.max(farthest, distance);

		if (distance > far) {
			return 'release';
		}

		return distance === 0 || (distance <= near && distance <= farthest - Nearer) ? 'prepare' : null;
	};
}

/** Gigabytes. A phone that says it has less is not even asked to try; an iPhone never says */
const LeastMemory = 4;

export const isTooSmall = (memory: number | undefined): boolean => memory < LeastMemory;

export default function createGarden(context: ThreeContext): ThreePart {
	if (!SnorkelConfig.garden.on || !isIslandShown() || !context.renderer.backend.isWebGPUBackend) {
		return {};
	}

	const record = isPhone() ? createGardenRecord(getStorage()) : null;

	if (record?.isBroken || (record && isTooSmall((navigator as Navigator & {deviceMemory?: number}).deviceMemory))) {
		return {};
	}

	record?.watch();

	/** Memory for the garden beside the island */
	const isRoomy = device !== 'weak';

	const {near, far} = SnorkelConfig.garden;
	const controls = context.systemManager.getSystem(ControlsSystem);
	const isDeep = (x: number, z: number): boolean => isSnorkelPlace(x, z) && getIslandFloor(x, z) < -Deep;
	const shore = createShore(near, far);
	const dive = createDive(() => door.enter());
	let door: Door = null;
	let isAsked = false;
	let sinceLook = 0;

	const prepare = async (): Promise<void> => {
		if (!isAsked) {
			isAsked = true;

			try {
				door = (await import("~/app/three/gardenDoor")).default({
					pause: isPaused => gameHud.isPaused = isPaused,
					comeUp: () => controls.comeUp(),
					record
				});
			} catch (error) {
				console.error('garden:', error);
			}
		}

		door?.prepare();
	};

	return {
		update: (deltaTime: number): void => {
			const isUnder = controls.isSwimming && context.camera.position.y < 0 && context.mapShare < 1;

			sinceLook += deltaTime;

			if (!isRoomy) {
				if (isUnder) {
					prepare();
				} else if (!controls.isSwimming) {
					door?.release();
				}
			} else if (sinceLook >= Look && context.mapShare < 1) {
				const {x, z} = controls.personPosition;
				// flying by is not coming down to the water
				const isOnFoot = controls.walkState === 'walking';
				const todo = isOnFoot ? shore(getWaterDistance(x, z, far, isDeep)) : null;

				sinceLook = 0;

				if (todo === 'prepare') {
					prepare();
				} else if (todo === 'release') {
					door?.release();
				}
			}

			dive(isUnder, door?.isReady ?? false);
		}
	};
}
