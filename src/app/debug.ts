import {createDebugStorage, isDebugAddress} from "../lib/game/debug";
import type {Storage} from "../lib/game/slots";
import {createStoryStorage} from "../lib/game/story/entry";
import {isStoryMode} from "./storyMode";

/** Add `?debug` to the address: a test game beside the real one (#338) */
export const isDebugMode: boolean = typeof location !== 'undefined' && isDebugAddress(location.search);

/** A game with somebody else (#890) is kept nowhere: what is written goes with the page */
let apart: Storage = null;

export function playApart(): void {
	const kept = new Map<string, string>();
	apart = {
		getItem: key => kept.get(key) ?? null,
		setItem: (key, value) => void kept.set(key, value),
		removeItem: key => void kept.delete(key)
	};
}

export const isApart = (): boolean => apart !== null;

/** A test game and the survival story each have names of their own */
function openStorage(): Storage {
	const storage = isDebugMode ? createDebugStorage(localStorage) : localStorage;

	return isStoryMode ? createStoryStorage(storage) : storage;
}

/** Where the game is kept. The only way to it, so that a test game cannot touch the real one. May throw, as localStorage does */
export const getGameStorage = (): Storage => apart ? apart : openStorage();
