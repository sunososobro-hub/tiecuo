// The pages before the game (#292): home and choosing who to be. What the game needs to know of them is here.

import {Who} from "../../lib/game/who";
import {isDebugAddress} from "../../lib/game/debug";
import {GameMode, StartPlaces} from "../../lib/game/mode";
import {defaultPlayer} from "../../lib/game/who";
import {setAside} from "../../lib/game/slots";
import {HuntKey, readHunt} from "../../lib/game/island";
import {getGameStorage} from "../debug";
import {offStorySearch} from "../../lib/game/story/entry";
import {isStoryMode} from "../storyMode";
import {createStoryStart, getStoryWaiting} from "./storyStart";
import {getTrainStart} from "../../lib/scenery/train";
import {islandSearch, isIslandShown, IslandStart, offIslandSearch, showIsland, wantsIsland} from "../../lib/scenery/island";
import {diveSearch, wantsDive} from "../../lib/scenery/sea";
import {SnorkelConfig} from "../../lib/scenery/snorkel";

export interface Start {
	/** A new person; without one the game kept in this browser goes on */
	who?: Who;
	place?: {lat: number; lon: number; yaw?: number};
	/** Without one, the zombie game */
	mode?: GameMode;
}

/** A link with a place in it, ?fly or ?menu=0 goes straight to the map as before; ?debug too, unless ?menu=1 is asked for */
const wantsMenu = (): boolean => {
	if (typeof location === 'undefined' || location.hash && !new URLSearchParams(location.search).has('room')) {
		return false;
	}

	const query = new URLSearchParams(location.search);

	return query.has('room') || !query.has('fly') && query.get('menu') !== '0' && (!isDebugAddress(location.search) || query.get('menu') === '1');
};

/** Where a game of this mode begins: that of the island is taken up where it was left (#768) */
export function getStartPlace(mode: GameMode): {lat: number; lon: number; yaw?: number} {
	try {
		const saved = mode === 'infect' && readHunt(getGameStorage().getItem(HuntKey));

		return saved ? {lat: saved.lat, lon: saved.lon} : StartPlaces[mode];
	} catch (e) {
		return StartPlaces[mode];
	}
}

/**
 * Where the camera waits while nobody stands anywhere yet (#874): behind the home page, and before a game of the dead asked
 * for by a reload, the street the main button leads to is fetched and built already. Null: the usual way
 */
export function getWaitingPlace(open: boolean, mode: GameMode): {lat: number; lon: number} | null {
	if (!open && isStoryMode) {
		return getStoryWaiting();
	}

	if (!open && mode === 'relax' && isIslandShown()) {
		// straight to the island by its address (#1031)
		return IslandStart;
	}

	if (!open && mode === 'relax' && typeof location !== 'undefined' && new URLSearchParams(location.search).has('train')) {
		// straight to a platform of the line (#1163): waited for as the island is, so that the game does not begin elsewhere
		return getTrainStart(location.search);
	}

	if (!open && mode === 'relax' && typeof location !== 'undefined' && wantsDive(location.search)) {
		return SnorkelConfig.start;
	}

	return open || mode === 'infect' ? getStartPlace('infect') : null;
}

const AgainKey = 'tiecuo-again';

/** The next load goes straight into the game of the first of the dead (#728) */
export function playInfectNext(): void {
	try {
		sessionStorage.setItem(AgainKey, 'infect');
	} catch (e) {
		// not allowed: the home page comes instead
	}
}

/** The next load goes straight into the driving */
export function playRaceNext(): void {
	try {
		sessionStorage.setItem(AgainKey, 'race');
	} catch (e) {
		// not allowed: the home page comes instead
	}
}

/**
 * To the island of the scenery mode (#1031), always by a fresh load: whether it is on the map is settled before the first
 * tile. Its address stays, so that loading again or sending the link leads there too
 */
export function goToIsland(): void {
	location.assign(location.pathname + islandSearch(offStorySearch(location.search)));
}

/** To the beach of 綠島 (#1208), by a fresh load, as to the island: whether one snorkels is settled when a page starts */
export function goToDive(): void {
	location.assign(location.pathname + diveSearch(location.search));
}

/** `location.reload()`, and without the scenery (the island, the beach) or the survival story if this page has it */
export function reloadOffIsland(): void {
	const isScenery = wantsIsland(location.search) || wantsDive(location.search);
	const search = offStorySearch(isScenery ? offIslandSearch(location.search) : location.search);

	if (search !== location.search) {
		location.assign(location.pathname + search);
	} else {
		location.reload();
	}
}

/** The next load shows the home page, whatever the address says (#756) */
export function playHomeNext(): void {
	try {
		sessionStorage.setItem(AgainKey, 'home');
	} catch (e) {
		// not allowed: an address without a place shows the home page anyway
	}
}

/** The next load goes straight into a new zombie game (#543). With `who`, the one chosen on the home page (#560) */
export function playZombieNext(who?: Who): void {
	try {
		sessionStorage.setItem(AgainKey, who ? JSON.stringify(who) : '1');
	} catch (e) {
		// not allowed: the home page comes instead
	}
}

// null: not asked for; {}: somebody new; {who}: the one chosen before the reload
const takeAgain = (): {who?: Who; mode?: GameMode; home?: true} | null => {
	try {
		const again = sessionStorage.getItem(AgainKey);
		sessionStorage.removeItem(AgainKey);

		if (again === 'home') {
			return {home: true};
		}

		return again === null ? null : again === '1' ? {} : again === 'infect' || again === 'race' ? {mode: again} : {who: JSON.parse(again)};
	} catch (e) {
		return null;
	}
};

class Menu {
	/** True while the pages are over the game, which then waits */
	public open: boolean = wantsMenu();
	private start: Start = null;
	/** A game is going on behind, or has been */
	public started: boolean = false;
	/** Who was just chosen, for a game that has nothing saved yet */
	public who: Who = null;
	/** A game was just chosen and the cover with the progress bar is up, or about to be (#734, `entering.ts`) */
	public isEntering: boolean = false;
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
		const again = takeAgain();

		if (again?.who) {
			// only now: the page that was left has saved its game once more on the way out
			try {
				setAside(getGameStorage());
			} catch (e) {
				console.warn('The earlier game cannot be put aside', e);
			}
		}

		if (again?.home) {
			this.open = true;
		} else if (isStoryMode) {
			// straight into the survival story by its address (#1148); a place in the address is stood at as it is
			const start = createStoryStart();
			this.open = false;

			if (location.hash) {
				this.who = start.who ?? null;
			} else {
				this.close(start);
			}
		} else if (again) {
			const mode = again.mode ?? 'zombie';
			this.close({who: again.who ?? defaultPlayer(), place: getStartPlace(mode), mode});
		} else if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('train')) {
			// the scenery train (#1163), not yet on the home page: straight to a platform of the line, on the map of Taiwan
			if (location.hash) {
				this.open = false;
				this.mode = 'relax';
			} else {
				this.close({who: defaultPlayer(), place: getTrainStart(location.search), mode: 'relax'});
			}
		} else if (typeof location !== 'undefined' && wantsIsland(location.search)) {
			// a link to the scenery (#1031): before the first tile is asked for, as the island is on the map or is not
			showIsland(true);

			if (location.hash) {
				this.open = false;
				this.mode = 'relax';
			} else {
				this.close({who: defaultPlayer(), place: IslandStart, mode: 'relax'});
			}
		} else if (typeof location !== 'undefined' && wantsDive(location.search)) {
			// the beach of 綠島, or the place in the address (#1208)
			if (location.hash) {
				this.open = false;
				this.mode = 'relax';
			} else {
				this.close({who: defaultPlayer(), place: SnorkelConfig.start, mode: 'relax'});
			}
		}

		this.started = !this.open;
	}

	/** Back to the home page in the middle of a game (#560): the game stands still until `back` */
	public reopen(): void {
		this.open = true;
		this.tell();
	}

	public back(): void {
		this.open = false;
		this.tell();
	}

	/** True while the home page is over a game already going */
	public get paused(): boolean {
		return this.open && this.started;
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
		this.started = true;
		this.isEntering = true;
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
