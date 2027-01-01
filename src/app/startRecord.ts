// How far the last start got (#593). iOS closes a page that takes too much memory without a word and loads it again:
// the only trace is what was written down before. The record is partmoor's startlog (#885); here are this game's numbers and words.
// After two starts in a row that never got anywhere a phone gets the light picture; a day without playing gives the usual one back.

import '../../partmoor/startlog.js';

export interface Start {
	/** How far it got */
	step: string;
	/** In the game, before the end */
	seconds: number;
	/** The page was in front of somebody and had not lasted yet: found like this, it was closed from outside */
	open: boolean;
	/** Starts in a row that went wrong, this one left out */
	fails: number;
	/** The light picture was on */
	safe: boolean;
	/** The engine that drew it */
	about: string;
	/** The last error, short */
	note: string;
	at: number;
}

/** Whoever has played for so long has got into the game */
export const LastingSeconds = 120;
/** Starts that went wrong before the light picture comes, and before the page asks instead of trying again by itself */
export const LightAfter = 2;
export const AskAfter = 4;

/** ?light=1 and ?light=0 have the last word; without them the count decides */
export function askedLight(search: string): boolean | undefined {
	const asked = new URLSearchParams(search).get('light');

	return asked === '1' ? true : asked === '0' ? false : undefined;
}

export function describe({step, seconds, open, fails, safe, about, note}: Start): string {
	return [
		`上次：${step}${seconds > 0 ? ` ${Math.round(seconds)} 秒` : ''}`,
		open ? '突然斷掉' : '正常離開',
		about || '還沒開始畫',
		safe ? '省電模式' : '一般畫質',
		`先前連續失敗 ${fails} 次`,
		note
	].filter(Boolean).join('｜');
}

function createRecord(): ReturnType<typeof Partmoor.createStartLog> {
	const isPage = typeof window !== 'undefined' && typeof location !== 'undefined';
	let storage: Storage = null;

	try {
		storage = isPage ? window.localStorage : null;
	} catch (e) {
		// not allowed
	}

	return Partmoor.createStartLog('tiecuo', {
		lastingSeconds: LastingSeconds,
		safeAfter: LightAfter,
		safe: isPage ? askedLight(location.search) : false,
		mayBeSafe: isPage && !!window.matchMedia?.('(pointer: coarse)').matches,
		storage
	});
}

class StartRecord {
	private readonly log = createRecord();

	/** What the start before this one left behind */
	public get last(): Start | null {
		return this.log.last;
	}

	public get isLight(): boolean {
		return this.log.safe;
	}

	/** Bad starts in a row before this one */
	public get fails(): number {
		return this.log.fails;
	}

	/** The last error of this start, short */
	public get note(): string {
		return this.log.note;
	}

	/** In the game, of this start */
	public get seconds(): number {
		return this.log.seconds;
	}

	public reach(step: string, engine?: string): void {
		this.log.reach(step, engine);
	}

	/** Once in every frame of the game */
	public play(seconds: number): void {
		this.log.play(seconds);
	}

	public noteError(error: unknown): void {
		this.log.noteError(error);
	}

	/** This start went wrong and the page knows it: counted here, not again by the next one */
	public fail(error: unknown): void {
		this.log.fail(error);
	}

	/** The graphics card was taken away mid-game. Early on, the same picture would only run into the same wall (#982) */
	public lose(reason: unknown): void {
		this.log.fail(reason, {safe: true});
	}

	/** The player wants the usual picture back */
	public forget(): void {
		this.log.forget();
	}
}

export default new StartRecord();
