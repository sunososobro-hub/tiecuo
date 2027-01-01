import {areaName} from "../../../../lib/game/quickPlaces";

/**
 * Places by their name, from the public server of Nominatim. Its rules
 * (https://operations.osmfoundation.org/policies/nominatim/): asked on a press only, never while typing; at most once
 * a second; the same words are not asked again; the data is credited where it is shown
 */
export interface Place {
	id: string;
	lat: number;
	lon: number;
	name: string;
	type: string;
}

const Endpoint = 'https://nominatim.openstreetmap.org/search';
const ReverseEndpoint = 'https://nominatim.openstreetmap.org/reverse';
const Gap = 1000;
const GiveUpAfter = 10000;

const asked: Map<string, Promise<Place[]>> = new Map();
let nextAt = 0;

/** At most one a second, whichever question it is */
const request = async (url: string): Promise<any> => {
	const now = Date.now();
	const wait = Math.max(0, nextAt - now);
	nextAt = now + wait + Gap;

	if (wait > 0) {
		await new Promise(resolve => setTimeout(resolve, wait));
	}

	const abort = new AbortController();
	const timer = setTimeout(() => abort.abort(), GiveUpAfter);

	try {
		const response = await fetch(url, {signal: abort.signal});

		if (!response.ok) {
			throw new Error(`Nominatim answered ${response.status}`);
		}

		return await response.json();
	} finally {
		clearTimeout(timer);
	}
};

const ask = async (text: string): Promise<Place[]> => {
	const query = `q=${encodeURIComponent(text)}&format=jsonv2&countrycodes=tw&accept-language=zh-TW&limit=5`;
	const entries: any[] = await request(`${Endpoint}?${query}`);

	return entries.map(entry => ({
		id: String(entry.place_id),
		lat: parseFloat(entry.lat),
		lon: parseFloat(entry.lon),
		name: entry.display_name,
		type: `${entry.type}, ${entry.category}`
	}));
};

const areas: Map<string, Promise<string>> = new Map();

/** The county and town of a spot, '' when it has none; asked once for about the same kilometer, on a press only */
export function searchArea(lat: number, lon: number): Promise<string> {
	const spot = `lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`;
	let answer = areas.get(spot);

	if (!answer) {
		answer = request(`${ReverseEndpoint}?${spot}&format=jsonv2&zoom=14&accept-language=zh-TW`)
			.then(entry => areaName(entry?.address));
		areas.set(spot, answer);
		answer.catch(() => areas.delete(spot));
	}

	return answer;
}

/** Up to five places in Taiwan; rejects when the server cannot be reached or refuses */
export default function searchPlaces(text: string): Promise<Place[]> {
	const words = text.trim();

	if (!words) {
		return Promise.resolve([]);
	}

	let answer = asked.get(words);

	if (!answer) {
		answer = ask(words);
		asked.set(words, answer);
		// a failure is not an answer: the next press asks again
		answer.catch(() => asked.delete(words));
	}

	return answer;
}
