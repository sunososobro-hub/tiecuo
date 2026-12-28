// What this device can take, found out before the game starts (#593): the player never has to set anything. How it goes from there
// is for the frame rate to say (#598). What a browser does not tell counts as little: an iPhone never says how much memory it has.

export type DeviceClass = 'weak' | 'medium' | 'computer';

export interface DeviceFacts {
	/** A finger is the main pointer */
	isPhone: boolean;
	/** Gigabytes, at the most 8. Undefined where the browser keeps it to itself */
	memory?: number;
	cores?: number;
	/** Side of the largest picture the graphics card takes. Undefined when there is none */
	largestPicture?: number;
}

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

const EnoughMemory = 6;
const EnoughCores = 8;
const EnoughPicture = 8192;

export function classifyDevice({isPhone, memory, cores, largestPicture}: DeviceFacts): DeviceClass {
	if (!isPhone) {
		return 'computer';
	}

	return memory >= EnoughMemory && cores >= EnoughCores && largestPicture >= EnoughPicture ? 'medium' : 'weak';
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

function readLargestPicture(): number | undefined {
	try {
		const gl = document.createElement('canvas').getContext('webgl2');
		const size = gl?.getParameter(gl.MAX_TEXTURE_SIZE);

		// phones allow only a few of these at once
		gl?.getExtension('WEBGL_lose_context')?.loseContext();

		return size;
	} catch (e) {
		return undefined;
	}
}

export function readDevice(): DeviceFacts {
	if (typeof window === 'undefined' || !window.matchMedia?.('(pointer: coarse)').matches) {
		return {isPhone: false};
	}

	const {deviceMemory: memory, hardwareConcurrency: cores} = navigator as Navigator & {deviceMemory?: number};

	// not asked for where it would change nothing
	return {isPhone: true, memory, cores, largestPicture: memory >= EnoughMemory ? readLargestPicture() : undefined};
}

export const device: DeviceClass = classifyDevice(readDevice());
