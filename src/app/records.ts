import {changeRecords, readRecords, Records, RecordsKey} from "../lib/game/records";
import {getGameStorage} from "./debug";

/** Where the browser keeps nothing, the records last until the page is closed */
const own = new Map<string, string>();
const fallback = {
	getItem: (key: string): string | null => own.get(key) ?? null,
	setItem: (key: string, value: string): void => void own.set(key, value),
	removeItem: (key: string): void => void own.delete(key)
};

export function getRecords(): Records {
	try {
		if (own.size === 0) {
			return readRecords(getGameStorage().getItem(RecordsKey));
		}
	} catch (e) {
		// not allowed in this browser
	}

	return readRecords(fallback.getItem(RecordsKey));
}

export function updateRecords(change: (records: Records) => void): void {
	try {
		if (own.size === 0) {
			changeRecords(getGameStorage(), change);
			return;
		}
	} catch (e) {
		// full or not allowed: go on from what is there
		own.set(RecordsKey, JSON.stringify(getRecords()));
	}

	changeRecords(fallback, change);
}
