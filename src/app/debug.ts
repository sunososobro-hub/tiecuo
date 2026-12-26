import {createDebugStorage, isDebugAddress} from "../lib/game/debug";
import type {Storage} from "../lib/game/slots";

/** Add `?debug` to the address: a test game beside the real one (#338) */
export const isDebugMode: boolean = typeof location !== 'undefined' && isDebugAddress(location.search);

/** Where the game is kept. The only way to it, so that a test game cannot touch the real one. May throw, as localStorage does */
export const getGameStorage = (): Storage => isDebugMode ? createDebugStorage(localStorage) : localStorage;
