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
const Gap = 1000;
const GiveUpAfter = 10000;

const asked: Map<string, Promise<Place[]>> = new Map();
let nextAt = 0;

const ask = async (text: string): Promise<Place[]> => {
	const now = Date.now();
	const wait = Math.max(0, nextAt - now);
	nextAt = now + wait + Gap;

	if (wait > 0) {
		await new Promise(resolve => setTimeout(resolve, wait));
	}

	const query = `q=${encodeURIComponent(text)}&format=jsonv2&countrycodes=tw&accept-language=zh-TW&limit=5`;
	const abort = new AbortController();
	const timer = setTimeout(() => abort.abort(), GiveUpAfter);

	try {
		const response = await fetch(`${Endpoint}?${query}`, {signal: abort.signal});

		if (!response.ok) {
			throw new Error(`Nominatim answered ${response.status}`);
		}

		const entries: any[] = await response.json();

		return entries.map(entry => ({
			id: String(entry.place_id),
			lat: parseFloat(entry.lat),
			lon: parseFloat(entry.lon),
			name: entry.display_name,
			type: `${entry.type}, ${entry.category}`
		}));
	} finally {
		clearTimeout(timer);
	}
};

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
