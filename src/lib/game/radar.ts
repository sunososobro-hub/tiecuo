// Who is where while playing the first of the dead (#807): the numbers at the top, the big map, and the dots of the small round
// map (`Minimap`). The game hands it in, the maps read it. Pure data: no drawing
// 自己寫 radar：partmoor 沒有地圖點位的零件；誰算「看得到」只有這個模式用
import type {Human} from "./infection";
import {countDead, countLive, IslandState} from "./island";

export interface Point {
	x: number;
	z: number;
}

export interface Radar {
	living: Point[];
	/** The others of the dead: the player is not one of them */
	dead: Point[];
	/** Where one of them has just cried, 1 just now to 0 gone (#811) */
	cries?: (Point & {fresh: number})[];
	/** For the last few: where the nearest is, on the rim when it is farther than the map goes */
	lead?: Point | null;
	/** A tap on the small map */
	open(): void;
}

/** Out of sight until found: in the furniture, or down behind cover (#773) */
export const isUnfound = (human: Human): boolean => human.held === 'hidden' || !human.held && human.mood === 'hide';

/** Those near who have a dot: the unfound have none, or hiding would be for nothing. Of the very last ones all do (#811), or they would never be found */
export const radarLiving = (humans: Human[], isAll: boolean = false): Human[] => isAll ? humans : humans.filter(human => !isUnfound(human));

/** The living and the player's own kind on the whole island, those in person counted in */
export const tally = (island: IslandState, game: {humans: unknown[]; turned: unknown[]}): {live: number; dead: number} => ({
	live: countLive(island) + game.humans.length,
	dead: countDead(island) + game.turned.length
});

let radar: Radar = null;
const listeners: Set<(isOn: boolean) => void> = new Set();

export const getRadar = (): Radar => radar;

/** Null puts the small map away */
export function setRadar(next: Radar | null): void {
	const changed = !radar !== !next;
	radar = next;

	if (changed) {
		listeners.forEach(listener => listener(Boolean(next)));
	}
}

export function onRadar(listener: (isOn: boolean) => void): () => void {
	listeners.add(listener);
	listener(Boolean(radar));

	return () => {
		listeners.delete(listener);
	};
}
