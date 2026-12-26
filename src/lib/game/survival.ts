import type {ShopType} from "./supplies";
import {getStoreFront, StoreFront} from "./storeFronts";

// The numbers of the neighbourhood and the places with supplies, as the screen shows them

export interface Counts {
	alive: number;
	infected: number;
	zombie: number;
}

/** Shown until the outbreak logic calls `setCounts`, and marked on screen as made up */
export const SampleCounts: Counts = {alive: 1240, infected: 86, zombie: 31};

let current: {counts: Counts; sample: boolean} = {counts: SampleCounts, sample: true};

/** Where the outbreak logic hands in the real numbers of the area around the player; null goes back to the sample */
export function setCounts(counts: Counts | null): void {
	current = counts ? {counts, sample: false} : {counts: SampleCounts, sample: true};
}

export function getCounts(): {counts: Counts; sample: boolean} {
	return current;
}

export type ResourceKind = 'food' | 'medicine' | 'water';

export const ResourceKinds: {kind: ResourceKind; label: string}[] = [
	{kind: 'food', label: '食物'},
	{kind: 'medicine', label: '藥品'},
	{kind: 'water', label: '水源'}
];

export type LandmarkKind = 'hospital' | 'police' | 'school' | 'hardware' | 'military';

export interface Place {
	kind: ResourceKind | LandmarkKind;
	lat: number;
	lon: number;
	/** Which OSM object it is (node 0, way 1, relation 2): the supply book keeps what was taken by this */
	id: number;
	osmType: number;
	/** Set when the supply book has stock for it */
	shop?: ShopType;
	/** Convenience stores only: which of the two store fronts stands there (#183) */
	front?: StoreFront;
}

export function overpassQuery(lat: number, lon: number, radius: number): string {
	const around = `(around:${radius},${lat.toFixed(5)},${lon.toFixed(5)})`;

	return '[out:json][timeout:25];(' +
		`nwr["amenity"~"^(hospital|clinic|police|school|marketplace)$"]${around};` +
		`nwr["amenity"="fast_food"]["cuisine"~"breakfast"]${around};` +
		`nwr["shop"~"^(convenience|supermarket|hardware|doityourself|grocery|general)$"]${around};` +
		`nwr["landuse"="military"]${around};` +
		`nwr["amenity"~"^(pharmacy|drinking_water)$"]${around};` +
		`nwr["natural"="spring"]${around};` +
		`nwr["man_made"="water_well"]${around};` +
		');out center 300;';
}

/** How long one server gets before the next is asked */
const RequestTimeout = 30000;

/**
 * The places from the first server that answers. When none does, the error says why the first one failed:
 * an HTTP status, 逾時, 連不上 or 伺服器忙 (an answer that says itself it is incomplete)
 */
export async function fetchPlaces(urls: string[], query: string, signal: AbortSignal, request: typeof fetch = fetch): Promise<Place[]> {
	let reason: string | null = null;

	for (const url of urls) {
		const attempt = new AbortController();
		const stop = (): void => attempt.abort();
		const timer = setTimeout(stop, RequestTimeout);
		signal.addEventListener('abort', stop);

		try {
			const response = await request(url, {method: 'POST', body: new URLSearchParams({data: query}), signal: attempt.signal});

			if (!response.ok) {
				throw new Error(String(response.status));
			}

			const json = await response.json();
			const places = parsePlaces(json);

			// Overpass answers 200 with a remark when the query ran out of time or memory: not the same as nothing around
			if (places.length === 0 && /error/i.test(json.remark ?? '')) {
				throw new Error('伺服器忙');
			}

			return places;
		} catch (e) {
			if (signal.aborted) {
				throw e;
			}

			console.warn('No places with supplies from', url, e);
			const message = (e as Error).message;
			reason = reason ?? (attempt.signal.aborted ? '逾時' : /^\d+$|伺服器忙/.test(message) ? message : '連不上');
		} finally {
			clearTimeout(timer);
			signal.removeEventListener('abort', stop);
		}
	}

	throw new Error(reason ?? '沒有伺服器');
}

interface OverpassElement {
	type?: string;
	id?: number;
	lat?: number;
	lon?: number;
	center?: {lat: number; lon: number};
	tags?: Record<string, string>;
}

const AmenityKinds: Record<string, Place['kind']> = {
	pharmacy: 'medicine', hospital: 'hospital', clinic: 'hospital', police: 'police', school: 'school'
};

const ShopTags: Record<string, ShopType> = {
	convenience: 'convenience', supermarket: 'supermarket', hardware: 'hardware', doityourself: 'hardware', grocery: 'grocery', general: 'grocery'
};

const OsmTypes = ['node', 'way', 'relation'];

function placeKind(tags: Record<string, string>): {kind: Place['kind']; shop?: ShopType} {
	const shop = ShopTags[tags.shop] ??
		(tags.amenity === 'marketplace' ? 'market' : /breakfast/.test(tags.cuisine ?? '') ? 'breakfast' : undefined);

	if (shop) {
		return {kind: shop === 'hardware' ? 'hardware' : 'food', shop};
	}

	if (tags.landuse === 'military') {
		return {kind: 'military', shop: 'military'};
	}

	const kind = AmenityKinds[tags.amenity] ?? 'water';

	if (kind === 'police' || tags.amenity === 'pharmacy') {
		return {kind, shop: tags.amenity as ShopType};
	}

	return {kind};
}

let latest: Place[] = [];

/** The places of the last answer, for whoever else draws them (the small map) */
export function getPlaces(): Place[] {
	return latest;
}

export function parsePlaces(json: {elements?: OverpassElement[]}): Place[] {
	const places: Place[] = [];

	for (const element of json.elements ?? []) {
		const at = element.center ?? element;
		const tags = element.tags ?? {};

		if (at.lat === undefined || at.lon === undefined) {
			continue;
		}

		const front = tags.shop === 'convenience' ? getStoreFront(tags, element.id ?? 0) : undefined;

		places.push({
			...placeKind(tags),
			...(front ? {front} : {}),
			lat: at.lat,
			lon: at.lon,
			id: element.id ?? 0,
			osmType: Math.max(0, OsmTypes.indexOf(element.type))
		});
	}

	latest = places;

	return places;
}

/** Metres and compass degrees (clockwise from north), good enough over a few kilometres */
export function distanceAndBearing(lat: number, lon: number, toLat: number, toLon: number): {distance: number; bearing: number} {
	const metresPerDegree = 111320;
	const north = (toLat - lat) * metresPerDegree;
	const east = (toLon - lon) * metresPerDegree * Math.cos(lat * Math.PI / 180);

	return {
		distance: Math.hypot(north, east),
		bearing: (Math.atan2(east, north) * 180 / Math.PI + 360) % 360
	};
}

export function nearest(places: Place[], kind: ResourceKind, lat: number, lon: number): {distance: number; bearing: number} | null {
	let best: {distance: number; bearing: number} | null = null;

	for (const place of places) {
		if (place.kind !== kind) {
			continue;
		}

		const found = distanceAndBearing(lat, lon, place.lat, place.lon);

		if (!best || found.distance < best.distance) {
			best = found;
		}
	}

	return best;
}

/** Which way to turn: an arrow for the bearing as seen by someone facing `heading`, both in degrees */
export function arrow(bearing: number, heading: number): string {
	return '↑↗→↘↓↙←↖'[Math.round((((bearing - heading) % 360) + 360) % 360 / 45) % 8];
}
