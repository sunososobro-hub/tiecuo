// A tab that dies whole (Chrome's STATUS_BREAKPOINT page, #1249) runs no more code, so what it was doing has to be written down
// while it lives. A page that closes properly takes its note away; a note nobody holds the lock of is of a tab that did not.
// Kept in this browser only.

const Prefix = 'tiecuo-alive-';

export interface Note {
	at: number;
	/** Was the page in front? A browser may throw away a page behind: that is no crash */
	visible: boolean;
	/** How many pages of the game were open, this one counted */
	tabs: number;
	text: string;
	short: string;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** The note of the newest page that is gone without taking it away, or null. All notes of gone pages are thrown away */
export function takeNote(storage: Storage, alive: string[]): Note | null {
	const keys = Array.from({length: storage.length}, (_, i) => storage.key(i))
		.filter(key => key.startsWith(Prefix) && !alive.includes(key));
	let found: Note = null;

	for (const key of keys) {
		try {
			const note: Note = JSON.parse(storage.getItem(key));

			if (note.visible && typeof note.text === 'string' && typeof note.short === 'string' && note.at > (found?.at ?? 0)) {
				found = note;
			}
		} catch (e) {
			// half written
		}

		storage.removeItem(key);
	}

	return found;
}

export class CrashTrail {
	private readonly key: string = Prefix + Math.random().toString(36).slice(2, 10);
	private tabs: number = 1;
	private isOver: boolean = false;

	/**
	 * @param write the note as it is now
	 * @param found called once with what an earlier page left behind
	 * Without locks (old browsers) nothing is written: a living page could not be told from a dead one
	 */
	public async start(write: (tabs: number) => Omit<Note, 'at' | 'tabs' | 'visible'>, found: (note: Note) => void): Promise<void> {
		const locks = (globalThis.navigator as any)?.locks;

		if (!locks) {
			return;
		}

		// held for as long as the page lives
		await new Promise<void>(held => locks.request(this.key, () => {
			held();

			return new Promise(() => {});
		}));

		const alive = async (): Promise<string[]> => (await locks.query()).held
			.map((lock: {name: string}) => lock.name).filter((name: string) => name.startsWith(Prefix));
		const beat = async (): Promise<void> => {
			this.tabs = (await alive()).length;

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

		try {
			const note = takeNote(localStorage, await alive());

			if (note) {
				found(note);
			}
		} catch (e) {
			// not allowed
		}

		addEventListener('pagehide', () => this.end());
		addEventListener('pageshow', () => this.isOver = false);
		document.addEventListener('visibilitychange', () => beat());
		setInterval(beat, 5000);
		beat();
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
