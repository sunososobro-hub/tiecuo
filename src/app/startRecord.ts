// How far the last start got (#593). iOS closes a page that takes too much memory without a word and loads it again:
// the only trace is what was written down before. After two starts in a row that never got anywhere a phone gets the light picture.

export interface Start {
	/** How far it got */
	step: string;
	/** In the game, before the end */
	seconds: number;
	/** The page was in front of somebody and had not lasted yet: found like this, it was closed from outside */
	open: boolean;
	/** Starts in a row that went wrong, this one left out */
	fails: number;
	/** The light picture was on. It stays on until the player says otherwise */
	light: boolean;
	engine: string;
	/** The graphics card was taken away before this start had lasted (#982): a phone comes back in the light picture */
	lost?: boolean;
	/** The last error, short */
	note: string;
	at: number;
}

const Key = 'tiecuo-start';
/** Whoever has played for so long has got into the game */
export const LastingSeconds = 120;
/** Starts that went wrong before the light picture comes, and before the page asks instead of trying again by itself */
export const LightAfter = 2;
export const AskAfter = 4;
/** Bad starts of long ago say nothing about today */
const ForgetAfter = 24 * 3600e3;
const WriteEvery = 5;
const NoteLength = 160;

/** How many starts in a row have gone wrong, from what the last one left behind */
export function countFails(last: Start | null, now: number): number {
	if (!last || !(now - last.at < ForgetAfter)) {
		return 0;
	}

	return last.fails + (last.open ? 1 : 0);
}

export function wantsLight(search: string, phone: boolean, last: Start | null, fails: number): boolean {
	const asked = new URLSearchParams(search).get('light');

	return asked === '1' || (asked !== '0' && phone && (fails >= LightAfter || !!last?.light || !!last?.lost));
}

const isPlain = (value: any): value is Start => (
	value !== null && typeof value === 'object' && typeof value.step === 'string' && Number.isFinite(value.fails) && Number.isFinite(value.at)
);

export function readStart(storage: Pick<Storage, 'getItem'>): Start | null {
	try {
		const value = JSON.parse(storage.getItem(Key));

		return isPlain(value) ? value : null;
	} catch (e) {
		// private window, blocked storage or rubbish: as if it were the first time
		return null;
	}
}

export function describe({step, seconds, open, fails, light, engine, note}: Start): string {
	return [
		`上次：${step}${seconds > 0 ? ` ${Math.round(seconds)} 秒` : ''}`,
		open ? '突然斷掉' : '正常離開',
		engine || '還沒開始畫',
		light ? '省電模式' : '一般畫質',
		`先前連續失敗 ${fails} 次`,
		note
	].filter(Boolean).join('｜');
}

class StartRecord {
	/** What the start before this one left behind */
	public readonly last: Start | null;
	public readonly isLight: boolean;
	private readonly storage: Storage = null;
	private readonly now: Start;
	private hasLasted: boolean = false;
	private isGone: boolean = false;
	private writtenAt: number = 0;

	public constructor() {
		const isPage = typeof window !== 'undefined' && typeof location !== 'undefined';

		try {
			this.storage = isPage ? window.localStorage : null;
		} catch (e) {
			// not allowed
		}

		this.last = this.storage && readStart(this.storage);

		const fails = countFails(this.last, Date.now());
		const phone = isPage && !!window.matchMedia?.('(pointer: coarse)').matches;

		this.isLight = isPage && wantsLight(location.search, phone, this.last, fails);
		this.now = {step: '載入', seconds: 0, open: false, fails, light: this.isLight, engine: '', note: '', at: 0};

		if (this.storage) {
			this.watch();
			this.write();
		}
	}

	/** Bad starts in a row before this one */
	public get fails(): number {
		return this.now.fails;
	}

	/** The last error of this start, short */
	public get note(): string {
		return this.now.note;
	}

	/** In the game, of this start */
	public get seconds(): number {
		return this.now.seconds;
	}

	private watch(): void {
		// closed while nobody looks is nothing special
		document.addEventListener('visibilitychange', () => this.write());
		window.addEventListener('pagehide', () => {
			this.isGone = true;
			this.write();
		});
		window.addEventListener('pageshow', () => {
			this.isGone = false;
			this.write();
		});
		window.addEventListener('error', ({message}) => this.noteError(message));
		window.addEventListener('unhandledrejection', ({reason}) => this.noteError(reason));
	}

	private write(): void {
		this.now.open = !this.hasLasted && !this.isGone && document.visibilityState === 'visible';
		this.now.at = Date.now();

		try {
			this.storage?.setItem(Key, JSON.stringify(this.now));
		} catch (e) {
			// full or not allowed: then the next start knows nothing
		}
	}

	public reach(step: string, engine: string = this.now.engine): void {
		if (step !== this.now.step || engine !== this.now.engine) {
			Object.assign(this.now, {step, engine});
			this.write();
		}
	}

	/** Once in every frame of the game */
	public play(seconds: number): void {
		// a page that comes back from behind has one very long frame
		this.now.seconds += Math.min(1, Math.max(0, seconds || 0));

		if (!this.hasLasted && this.now.seconds >= LastingSeconds) {
			this.hasLasted = true;
			this.now.fails = 0;
			this.write();
		} else if (this.now.seconds - this.writtenAt >= WriteEvery) {
			this.writtenAt = this.now.seconds;
			this.write();
		}
	}

	public noteError(error: unknown): void {
		const note = String((error as any)?.message ?? error).slice(0, NoteLength);

		if (note !== this.now.note) {
			this.now.note = note;
			this.write();
		}
	}

	/** This start went wrong and the page knows it: counted here, not again by the next one */
	public fail(error: unknown): void {
		this.now.fails++;
		this.isGone = true;
		this.noteError(error);
		this.write();
	}

	/** The graphics card was taken away mid-game. Early on, the same picture would only run into the same wall (#982) */
	public lose(reason: unknown): void {
		this.now.lost = !this.hasLasted;
		this.fail(reason);
	}

	/** The player wants the usual picture back */
	public forget(): void {
		Object.assign(this.now, {fails: 0, light: false, lost: false});
		this.isGone = true;
		this.write();
	}
}

export default new StartRecord();
