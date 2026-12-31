import {PMTiles} from 'pmtiles';
import KeptSource from "~/lib/tile-processing/vector/providers/KeptSource";
import Config from "~/app/Config";
import {isFujiTile} from "~/lib/tile-processing/vector/providers/fuji";
import {hasIslandMap} from "~/lib/scenery/island";

const OwnMapTimeout = 15000;
const OwnMapRetryDelay = 30000;

export interface OwnMapInfo {
	file: string;
	area: string;
	timestamp: string;
}

interface OwnMap {
	info: OwnMapInfo;
	archive: PMTiles;
}

class TimeoutError extends Error {}

let ownMap: Promise<OwnMap> = null;
let retryAt: number = 0;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout>;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new TimeoutError('Timeout')), OwnMapTimeout);
	});

	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function openOwnMap(): Promise<OwnMap> {
	const response = await fetch(`${Config.OwnMapEndpoint}/v/map.json`);

	if (!response.ok) {
		throw new Error(`Status: ${response.status}`);
	}

	const info: OwnMapInfo = await response.json();

	return {info, archive: new PMTiles(new KeptSource(`${Config.OwnMapEndpoint}/${info.file}`))};
}

async function getOwnMap(): Promise<OwnMap> {
	ownMap ??= openOwnMap();

	return ownMap;
}

/** Runs a request to our own map. Null when it can't be reached; after an error it is left alone for a while, so tiles don't all wait for it */
async function askOwnMap<T>(request: (map: OwnMap) => T | Promise<T>): Promise<T> {
	if (Date.now() < retryAt) {
		return null;
	}

	try {
		return await withTimeout(getOwnMap().then(request));
	} catch (e) {
		console.warn('Our own map is not available', e);

		// A slow device also runs into the timeout while it is busy building tiles, that says nothing about the server
		if (!(e instanceof TimeoutError)) {
			ownMap = null;
			retryAt = Date.now() + OwnMapRetryDelay;
		}

		return null;
	}
}

export async function getOwnMapInfo(): Promise<OwnMapInfo> {
	return askOwnMap(({info}) => info);
}

const smallMaps: Map<string, PMTiles> = new Map();

/** Their own files and their own errors: a failure there must not leave Taiwan alone for a while */
async function askSmallMap(file: string, x: number, y: number, zoom: number): Promise<ArrayBuffer> {
	if (!smallMaps.has(file)) {
		smallMaps.set(file, new PMTiles(new KeptSource(`${Config.OwnMapEndpoint}/${file}`)));
	}

	try {
		const own = await withTimeout(smallMaps.get(file).getZxy(zoom, x, y));

		return own ? own.data : null;
	} catch (e) {
		console.warn(`The small map ${file} is not available`, e);
		return null;
	}
}

/** Our own maps in R2 only (tools/map, #80). Null when they have no such tile or can't be reached: outside Taiwan and Fuji (#668) is blank */
export default async function fetchVectorTile(x: number, y: number, zoom: number): Promise<ArrayBuffer> {
	if (isFujiTile(x, y, zoom)) {
		return askSmallMap(Config.FujiMapFile, x, y, zoom);
	}

	if (hasIslandMap(x, y, zoom)) {
		return askSmallMap(Config.IslandMapFile, x, y, zoom);
	}

	const own = await askOwnMap(({archive}) => archive.getZxy(zoom, x, y));

	return own ? own.data : null;
}
