// The few well-known places offered beside the search box of the menu (partmoor#152): those nearest to where one is,
// from the list in src/resources/config.json, so that it is the same anywhere in Taiwan

export interface QuickPlace {
	name: string;
	lat: number;
	lon: number;
}

/** Meters: nearer than this, one is there already */
const Here = 500;

/** Near enough for putting places in order: a degree of longitude in Taiwan is shorter than one of latitude */
const meters = (a: {lat: number; lon: number}, b: {lat: number; lon: number}): number => {
	const x = (a.lon - b.lon) * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180);

	return Math.hypot(x, a.lat - b.lat) * 111320;
};

export function nearestPlaces(places: QuickPlace[], at: {lat: number; lon: number} | null, count = 4): QuickPlace[] {
	if (!at) {
		return [];
	}

	return places
		.map(place => ({place, away: meters(place, at)}))
		.filter(({away}) => away > Here)
		.sort((a, b) => a.away - b.away)
		.slice(0, count)
		.map(({place}) => place);
}

/** 「臺東縣 綠島鄉」 out of the `address` of a Nominatim reverse answer, '' when it names neither */
export function areaName(address: Record<string, string> | undefined): string {
	const {county, city, town, village, suburb, city_district: district} = address ?? {};
	const wide = county || city || '';
	const near = district || suburb || town || (county ? city : '') || village || '';

	return [wide, near === wide ? '' : near].filter(Boolean).join(' ');
}
