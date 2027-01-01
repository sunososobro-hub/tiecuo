import {device, DeviceNames} from "~/app/device";
import Menu from "~/app/menu/menuState";
import {isPhone} from "~/app/three/engineChoice";
import createDoor from "~/app/three/gardenDoor";
import loadGardenLife from "~/app/three/gardenLife";
import createGardenRecord, {GardenRecord} from "~/app/three/gardenRecord";
import {createNotice, createPanel, createStatus, describeStatus, getWish} from "~/app/three/gardenStatus";
import type {ThreeContext, ThreePart} from "~/app/three/parts";
import ControlsSystem from "~/app/systems/ControlsSystem";
import {getIslandFloor} from "~/app/terrain/islandLand";
import gameHud from "~/app/gameHud";
import {isSeaOpen} from "~/lib/scenery/sea";
import {isUnderSea} from "~/lib/scenery/seaLift";
import {hasGarden, isOldSeaLife, SnorkelConfig} from "~/lib/scenery/snorkel";

// With WebGPU one who goes under water in the sea is in the garden of abyssal-garden/ (#1118). It is made
// ready near the water, which is where 雲蓮島 and the beach of 綠島 are entered, and let go of again far from it (gardenDoor.ts). Whoever goes
// under before it is ready waits behind the colour of water. Where there is no garden, and once it has failed, there is the
// water of reef/reef.ts, and a line that says so (gardenStatus.ts). A phone with little memory gets
// only its shaders and big models ready there, the world once one wades in, and lets go of that on the way out of the water (#1281); one on which it took the page down does not get it again

/** Seconds between two looks at how far the water is */
const Look = 0.5;
/** Seconds out of the water after which a phone with little memory lets go: the edge of the water is not one line */
const Ashore = 3;
/** Meters of water in which one can go under */
const Deep = 1;

/** Once for each time the eyes go under, in the first picture there is of it */
export function createDive(enter: () => Promise<void>): (isUnder: boolean, isOpen: boolean) => void {
	let isArmed = true;
	let isAway = false;

	return (isUnder: boolean, isOpen: boolean): void => {
		if (!isUnder) {
			isArmed = true;
		} else if (isOpen && isArmed && !isAway) {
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

/**
 * What to do about the garden so many meters from the water. The quay on which the island is entered is 12 m from it, a few
 * seconds on foot: whoever waited for the first steps towards the water was in it long before the garden was ready
 */
export function getShoreTask(distance: number, {near, far}: {near: number; far: number}): 'prepare' | 'release' | null {
	return distance > far ? 'release' : distance <= near ? 'prepare' : null;
}

/** Gigabytes. A phone that says it has less is not even asked to try; an iPhone never says */
const LeastMemory = 4;

export const isTooSmall = (memory: number | undefined): boolean => memory < LeastMemory;

interface Memory {
	deviceMemory?: number;
}

/** Why there is no garden at all on this page; empty when there may be one */
function getObstacle(context: ThreeContext, record: GardenRecord | null, memory: number | undefined): string {
	if (!SnorkelConfig.garden.on) {
		return 'off';
	}

	if (!context.renderer.backend.isWebGPUBackend) {
		return 'webgl';
	}

	return record?.isBroken ? `broken ${record.why}`.trim() : record && isTooSmall(memory) ? 'small' : '';
}

export default function createGarden(context: ThreeContext): ThreePart {
	if (!isSeaOpen()) {
		return {};
	}

	const wish = getWish(location.search);
	const {garden} = SnorkelConfig;
	const {deviceMemory: memory} = navigator as Navigator & Memory;
	const record = isPhone() ? createGardenRecord(getStorage()) : null;

	if (wish === 'retry') {
		record?.forget();
	}

	const obstacle = getObstacle(context, record, memory);

	if (!obstacle) {
		record?.watch();
	}

	/** Memory for the garden beside the island */
	const isRoomy = device !== 'weak';

	const controls = context.systemManager.getSystem(ControlsSystem);
	/** Sea with the garden that one can go under in. Off the map of 雲蓮島 the depth is only known around one who swims, so any sea counts */
	const isDeep = (x: number, z: number): boolean => {
		const floor = getIslandFloor(x, z);

		return hasGarden(x, z, floor) && (floor === null ? controls.seaFloor.get(x, z) !== null : floor < -Deep);
	};
	const door = obstacle ? null : createDoor({
		pause: isPaused => gameHud.isPaused = isPaused,
		comeUp: () => controls.comeUp(),
		loadLife: isOldSeaLife(location.search) ? undefined : loadGardenLife,
		record
	});
	const dive = createDive(() => door.enter());
	const notice = createNotice();
	const panel = wish ? createPanel() : null;
	const idle = createStatus('failed', obstacle);
	let sinceLook = 0;
	let distance = Infinity;
	let dryFor = 0;

	/** Every so often: the way to the water, and what it means */
	const look = (): void => {
		const {x, z} = controls.personPosition;

		// flying by is not coming down to the water
		if (controls.walkState !== 'walking' || context.mapShare >= 1) {
			return;
		}

		distance = getWaterDistance(x, z, garden.far, isDeep);

		// a phone has its hands full until the street stands
		if (!door || (record && Menu.isEntering)) {
			return;
		}

		const todo = getShoreTask(distance, garden);

		if (todo === 'prepare') {
			door.prepare(!isRoomy);
		} else if (todo === 'release') {
			door.release();
		}
	};

	if (panel) {
		// not with the pictures of the game: it stands still while one waits or is in
		setInterval(() => panel(describeStatus(door?.status ?? idle, {
			離水: Number.isFinite(distance) ? `${Math.round(distance)} 公尺` : `${garden.far} 公尺以上`,
			裝置: `${DeviceNames[device]}${isRoomy ? '' : '（下水才長出世界）'}`,
			記憶體: memory && `${memory} GB`,
			核心: navigator.hardwareConcurrency,
			繪圖: context.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'
		})), Look * 1000);
	}

	return {
		update: (deltaTime: number): void => {
			// one only swims in the sea (#1208)
			const {x, z} = controls.personPosition;
			const isOver = controls.isSwimming && hasGarden(x, z, getIslandFloor(x, z));
			const isUnder = isOver && isUnderSea(context.camera.position.y) && context.mapShare < 1;

			sinceLook += deltaTime;

			if (door) {
				if (isOver && context.mapShare < 1) {
					// wading in: a few seconds before the eyes are under
					dryFor = 0;
					door.prepare();
				} else if (!isRoomy && !door.isLight && (dryFor += deltaTime) > Ashore) {
					door.release();
				}
			}

			if (sinceLook >= Look) {
				sinceLook = 0;
				look();
			}

			dive(isUnder, door?.isOpen ?? false);

			const status = door?.status ?? idle;

			// how far it is, the cover says
			notice.update(isUnder && status.state === 'failed', status, deltaTime);
		}
	};
}
