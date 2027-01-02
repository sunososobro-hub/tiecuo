// A tab that dies whole (Chrome's STATUS_BREAKPOINT page, #1249) runs no more code, so what it was doing has to be written down
// while it lives. A page that closes properly takes its note away; a note nobody holds the lock of is of a tab that did not.
// A browser also throws away tabs behind, to save memory. That is no crash, and where it cannot be told apart the note says so.
// Kept in this browser only.

const Prefix = 'tiecuo-alive-';
/** In the storage of the tab, which outlives its page: which of the notes was its own */
const MineKey = 'tiecuo-alive';
/** What is told at once: several tabs can go together */
const MostNotes = 4;

export interface Note {
	at: number;
	/** Was the page in front? */
	visible: boolean;
	/** How many pages of the game were open, this one counted */
	tabs: number;
	text: string;
	short: string;
}

/**
 * `crash`: it was in front, or it was behind and the browser says it did not throw it away.
 * `discard`: the browser threw it away. `unknown`: it was behind, and only its own tab could tell, which has not been opened again
 */
export type Ending = 'crash' | 'discard' | 'unknown';
export type Gone = Note & {ending: Ending};

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const Ranks: Ending[] = ['crash', 'unknown', 'discard'];

/**
 * The notes of the pages that are gone without taking them away: the crashes first, then the newest. All notes of gone pages are thrown away
 * @param own that of the page this tab had before, if any
 * @param isDiscarded did the browser throw that page away? Null where it does not tell
 */
export function takeNotes(storage: Storage, alive: string[], own: string | null = null, isDiscarded: boolean | null = null): Gone[] {
	const keys = Array.from({length: storage.length}, (_, i) => storage.key(i))
		.filter(key => key.startsWith(Prefix) && !alive.includes(key));
	const found: Gone[] = [];

	for (const key of keys) {
		try {
			const note: Note = JSON.parse(storage.getItem(key));

			if (typeof note.text === 'string' && typeof note.short === 'string' && note.at > 0) {
				const isOwn = key === own;
				const ending = isOwn && isDiscarded ? 'discard' : note.visible || isOwn && isDiscarded === false ? 'crash' : 'unknown';

				found.push({...note, ending});
			}
		} catch (e) {
			// half written
		}

		storage.removeItem(key);
	}

	return found.sort((a, b) => Ranks.indexOf(a.ending) - Ranks.indexOf(b.ending) || b.at - a.at).slice(0, MostNotes);
}

/** The key of the page this tab had before, and from now on that of this one */
function swapMine(key: string): string | null {
	try {
		const before = sessionStorage.getItem(MineKey);
		sessionStorage.setItem(MineKey, key);

		return before;
	} catch (e) {
		return null;
	}
}

/** A phone ends pages behind from outside the browser, which then knows nothing of it; Safari never tells */
function wasDiscarded(): boolean | null {
	const {wasDiscarded: told} = document as {wasDiscarded?: boolean};

	return told || (told === false && !window.matchMedia?.('(pointer: coarse)').matches ? false : null);
}

export class CrashTrail {
	private readonly key: string = Prefix + Math.random().toString(36).slice(2, 10);
	private tabs: number = 1;
	private isOver: boolean = false;
	private hasStarted: boolean = false;
	/** Writes the note as it is now; nothing before the lock is held */
	public beat: () => void = () => {};

	/**
	 * Before anything big is made, so that a page that dies on the way leaves a note too. The first call counts.
	 * @param write the note as it is now
	 * @param found called once with what earlier pages left behind, never with an empty list
	 * Without locks (old browsers) nothing is written: a living page could not be told from a dead one
	 */
	public async start(write: (tabs: number) => Omit<Note, 'at' | 'tabs' | 'visible'>, found: (notes: Gone[]) => void): Promise<void> {
		const locks = (globalThis.navigator as any)?.locks;

		if (!locks || this.hasStarted) {
			return;
		}

		this.hasStarted = true;

		// held for as long as the page lives
		await new Promise<void>(held => locks.request(this.key, () => {
			held();

			return new Promise(() => {});
		}));

		const alive = async (): Promise<string[]> => (await locks.query()).held
			.map((lock: {name: string}) => lock.name).filter((name: string) => name.startsWith(Prefix));

		this.beat = (): void => {
			if (this.isOver) {
				return;
			}

			try {
				const note: Note = {...write(this.tabs), at: Date.now(), tabs: this.tabs, visible: document.visibilityState === 'visible'};

				localStorage.setItem(this.key, JSON.stringify(note));
			} catch (e) {
				// full or not allowed
			}
		};

		const count = async (): Promise<void> => {
			this.tabs = (await alive()).length;
			this.beat();
		};
		const own = swapMine(this.key);

		try {
			const notes = takeNotes(localStorage, await alive(), own, wasDiscarded());

			if (notes.length > 0) {
				found(notes);
			}
		} catch (e) {
			// not allowed
		}

		addEventListener('pagehide', () => this.end());
		addEventListener('pageshow', () => this.isOver = false);
		// at once: whether it was in front decides what the note is taken for
		document.addEventListener('visibilitychange', () => this.beat());
		setInterval(count, 5000);
		await count();
	}

	/** Closed properly, or what happened is written down elsewhere */
	public end(): void {
		this.isOver = true;

		try {
			localStorage.removeItem(this.key);
		} catch (e) {
			// not allowed
		}
	}
}
