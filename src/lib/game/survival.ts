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

export type LandmarkKind = 'hospital' | 'police' | 'school';

export interface Place {
	kind: ResourceKind | LandmarkKind;
	lat: number;
	lon: number;
}

export function overpassQuery(lat: number, lon: number, radius: number): string {
	const around = `(around:${radius},${lat.toFixed(5)},${lon.toFixed(5)})`;

	return '[out:json][timeout:25];(' +
		`nwr["amenity"~"^(hospital|clinic|police|school)$"]${around};` +
		`nwr["shop"~"^(convenience|supermarket)$"]${around};` +
		`nwr["amenity"~"^(pharmacy|drinking_water)$"]${around};` +
		`nwr["natural"="spring"]${around};` +
		`nwr["man_made"="water_well"]${around};` +
		');out center 300;';
}

interface OverpassElement {
	lat?: number;
	lon?: number;
	center?: {lat: number; lon: number};
	tags?: Record<string, string>;
}

const AmenityKinds: Record<string, Place['kind']> = {
	pharmacy: 'medicine', hospital: 'hospital', clinic: 'hospital', police: 'police', school: 'school'
};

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

		const kind: Place['kind'] = tags.shop ? 'food' : AmenityKinds[tags.amenity] ?? 'water';
		places.push({kind, lat: at.lat, lon: at.lon});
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
