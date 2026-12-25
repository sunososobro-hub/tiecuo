import {FetchSource, PMTiles} from 'pmtiles';
import Config from "~/app/Config";
import Utils from "~/app/Utils";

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

	return {info, archive: new PMTiles(new FetchSource(`${Config.OwnMapEndpoint}/${info.file}`))};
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
		console.warn('Our own map is not available, using the one of Streets GL', e);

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

/** Our own map in R2 first (tools/map); what is not in it comes from the server of Streets GL. Null if neither has the tile */
export default async function fetchVectorTile(x: number, y: number, zoom: number): Promise<ArrayBuffer> {
	const own = await askOwnMap(({archive}) => archive.getZxy(zoom, x, y));

	if (own) {
		return own.data;
	}

	const response = await fetch(Utils.resolveEndpointTemplate({
		template: Config.TilesEndpointTemplate,
		values: {x, y, z: zoom}
	}));

	return response.status === 200 ? response.arrayBuffer() : null;
}
