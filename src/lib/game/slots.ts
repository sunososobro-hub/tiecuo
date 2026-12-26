// The games of earlier people (#292). The game in play stays under `SaveKey`; starting with somebody new puts it
// aside instead of writing over it, and it can be taken up again.

import {Game, readGame, SaveKey} from "./save";

export const OthersKey = 'survival.others';
/** More than this many and the oldest is dropped */
const MaxOthers = 8;

export interface Storage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

/** The texts put aside that can still be read, newest first */
function readOthers(storage: Storage): string[] {
	try {
		const list = JSON.parse(storage.getItem(OthersKey));

		return Array.isArray(list) ? list.filter(text => typeof text === 'string' && readGame(text)) : [];
	} catch (e) {
		return [];
	}
}

function writeOthers(storage: Storage, others: string[]): void {
	if (others.length > 0) {
		storage.setItem(OthersKey, JSON.stringify(others.slice(0, MaxOthers)));
	} else {
		storage.removeItem(OthersKey);
	}
}

/** Every game one can go on with: the one in play first. `index` is what `resume` takes */
export function listGames(storage: Storage): {index: number; game: Game}[] {
	const current = readGame(storage.getItem(SaveKey));
	const games = readOthers(storage).map((text, index) => ({index, game: readGame(text)}));

	return current ? [{index: -1, game: current}, ...games] : games;
}

/** Puts the game in play aside, before a new one starts */
export function setAside(storage: Storage): void {
	const current = storage.getItem(SaveKey);

	if (readGame(current)) {
		writeOthers(storage, [current, ...readOthers(storage)]);
	}

	storage.removeItem(SaveKey);
}

/** Makes this one the game in play; the other one in play is put aside */
export function resume(storage: Storage, index: number): void {
	const others = readOthers(storage);
	const [chosen] = index >= 0 ? others.splice(index, 1) : [];

	if (!chosen) {
		return;
	}

	const current = storage.getItem(SaveKey);
	writeOthers(storage, readGame(current) ? [current, ...others] : others);
	storage.setItem(SaveKey, chosen);
}
