// What this device can take, found out before the game starts (#593): the player never has to set anything. How it goes from there
// is for the frame rate to say (#598). What a browser does not tell counts as little: an iPhone never says how much memory it has.
// Reading and sorting is partmoor's device (#947); here are this game's numbers.

import '../../partmoor/device.js';

export type DeviceClass = 'weak' | 'medium' | 'computer';

export interface DeviceLimits {
	/** Meters to the farthest tiles, and how many are kept, also behind the camera */
	mapMeters: number;
	mapTiles: number;
	/** Picture quality to begin with, 0 the best (PictureQuality.ts). On the careful side: up it goes by itself when all is smooth (#598) */
	firstQuality: number;
	/** Pixels across the widest picture of a shop or a piece of furniture */
	modelPicture: number;
	/** The same for the one sheet with all leaves of the woods */
	leafPicture: number;
}

/** A phone needs all three to be `medium`: gigabytes, cores, and the side of the largest picture its graphics card takes */
const Enough = {memory: 6, cores: 8, picture: 8192};

export function classifyDevice(facts: PartmoorDeviceFacts): DeviceClass {
	return Partmoor.classifyDevice(facts, Enough);
}

/** A tile of Taipei takes some twelve megabytes and as much again on the graphics card */
export const Limits: Record<DeviceClass, DeviceLimits> = {
	weak: {mapMeters: 2000, mapTiles: 28, firstQuality: 3, modelPicture: 512, leafPicture: 1024},
	medium: {mapMeters: 2500, mapTiles: 36, firstQuality: 2, modelPicture: 1024, leafPicture: 1024},
	// as it always was
	computer: {mapMeters: 8000, mapTiles: 150, firstQuality: 0, modelPicture: Infinity, leafPicture: Infinity}
};

/** After starts that never got into the game (startRecord.ts) */
export const LightReach = {mapMeters: 1500, mapTiles: 20};

export const DeviceNames: Record<DeviceClass, string> = {weak: '少', medium: '中', computer: '電腦'};

export const device: DeviceClass = classifyDevice(Partmoor.readDevice(Enough));
