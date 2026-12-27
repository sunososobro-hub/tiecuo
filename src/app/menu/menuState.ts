// The pages before the game (#292): home and choosing who to be. What the game needs to know of them is here.

import {Who} from "../../lib/game/who";
import {isDebugAddress} from "../../lib/game/debug";
import {GameMode, StartPlaces} from "../../lib/game/mode";
import {rollPlayer} from "../../lib/game/who";

export interface Start {
	/** A new person; without one the game kept in this browser goes on */
	who?: Who;
	place?: {lat: number; lon: number; yaw?: number};
	/** Without one, the zombie game */
	mode?: GameMode;
}

/** A link with a place in it, ?fly or ?menu=0 goes straight to the map as before; ?debug too, unless ?menu=1 is asked for */
const wantsMenu = (): boolean => {
	if (typeof location === 'undefined' || location.hash) {
		return false;
	}

	const query = new URLSearchParams(location.search);

	return !query.has('fly') && query.get('menu') !== '0' && (!isDebugAddress(location.search) || query.get('menu') === '1');
};

const AgainKey = 'tiecuo-again';

/** The next load goes straight into a new zombie game (#543) */
export function playZombieNext(): void {
	try {
		sessionStorage.setItem(AgainKey, '1');
	} catch (e) {
		// not allowed: the home page comes instead
	}
}

const takeAgain = (): boolean => {
	try {
		const again = sessionStorage.getItem(AgainKey) === '1';
		sessionStorage.removeItem(AgainKey);

		return again;
	} catch (e) {
		return false;
	}
};

class Menu {
	/** True while the pages are over the game, which then waits */
	public open: boolean = wantsMenu();
	private start: Start = null;
	/** Who was just chosen, for a game that has nothing saved yet */
	public who: Who = null;
	/** What is being played; a link straight to the map is the zombie game */
	public mode: GameMode = 'zombie';
	private readonly loaded: Record<string, number> = {textures: 0, engine: 0, people: 0};
	private readonly listeners: Set<(progress: number) => void> = new Set();

	/** How much of what is needed has come, 0 to 1 */
	public get progress(): number {
		const {textures, engine, people} = this.loaded;

		return textures * 0.3 + engine * 0.3 + people * 0.4;
	}

	public constructor() {
		if (takeAgain()) {
			this.close({who: rollPlayer(), place: StartPlaces.zombie, mode: 'zombie'});
		}
	}

	public report(part: 'textures' | 'engine' | 'people', share: number): void {
		this.loaded[part] = share;
		this.tell();
	}

	private tell(): void {
		for (const listener of this.listeners) {
			listener(this.progress);
		}
	}

	/** Told of every step of the progress, and when a game was chosen */
	public listen(listener: (progress: number) => void): () => void {
		this.listeners.add(listener);
		listener(this.progress);

		return () => {
			this.listeners.delete(listener);
		};
	}

	public close(start: Start): void {
		this.open = false;
		this.who = start.who ?? null;
		this.mode = start.mode ?? 'zombie';
		this.start = start;
		this.tell();
	}

	/** What was chosen, handed out once */
	public takeStart(): Start | null {
		const {start} = this;
		this.start = null;

		return start;
	}
}

export default new Menu;
