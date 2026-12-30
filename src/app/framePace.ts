// How often a phone draws (#843). Without a limit it works as hard as it can all the time and gets hot; thirty steady frames are enough.
// A computer draws as often as its screen, as before.
// 自己寫 frame pace：partmoor 沒有，這次排程也沒有它的寫入權限；和 smooth/quality 是同一類，之後搬過去

/** Frames a second in the game */
export const PhoneRate = 30;
/** Milliseconds from one of them to the next */
export const Beat = 1000 / PhoneRate;
/** The same where the player wants it smoother and the phone can (#1006, smoothRate.ts) */
export const SmoothRate = 60;
/** Two frames of a 120 Hz screen are far enough apart for that (16.7 ms), two of 144 Hz are not (13.9 ms) */
export const ShortestSmoothGap = 1000 / SmoothRate - 1.4;
/** Where nothing of the town is drawn (home page, pause): enough for what goes on behind it */
export const IdleRate = 10;
/** Under a panel only one of so many pictures is drawn, the game goes on at its own pace */
const PanelEvery = 3;

/** Milliseconds a frame may come too early or too late and still be the one that was waited for. Less than half a frame of 120 Hz */
const Slack = 4;

/** Which of the screen's frames are drawn. Asked once in each of them */
export class FramePace {
	private due: number = -Infinity;
	private last: number = -Infinity;
	/** Milliseconds between the last two that were drawn, by the clock of the browser's frames */
	public gap: number = 0;
	/** Milliseconds there are for a frame of the game */
	public beat: number = Beat;

	/**
	 * @param time of the browser's frame, milliseconds
	 * @param rate frames a second, null for all of them
	 */
	public take(time: number, rate: number | null): boolean {
		if (rate === null) {
			this.due = time;

			return this.draw(time);
		}

		if (rate === SmoothRate) {
			return this.takeSmooth(time);
		}

		const every = 1000 / rate;

		// `due` far ahead: the rate has just gone up, or the clock was set back
		if (time < this.due - Slack && this.due - time <= every + Slack) {
			return false;
		}

		// On time it stays on the beat, so that the average is right on any screen. Late, it starts anew instead of hurrying after
		this.due = Math.abs(time - this.due) <= Slack ? this.due + every : time + every;

		return this.draw(time);
	}

	/**
	 * At sixty a screen has few frames to choose from. On the beat of a clock 90 Hz would come after one, two, one, two of them; so it is
	 * always the first one that is far enough from the last: every second, or every third
	 */
	private takeSmooth(time: number): boolean {
		const gap = time - this.last;

		if (gap >= 0 && gap < ShortestSmoothGap) {
			return false;
		}

		this.due = time;

		return this.draw(time);
	}

	private draw(time: number): true {
		this.gap = time - this.last;
		this.last = time;

		return true;
	}
}

export interface PaceFacts {
	isPhone: boolean;
	/** The home page is open */
	isHome: boolean;
	/** The game stands still */
	isPaused: boolean;
	/** Between the home page and the game */
	isEntering: boolean;
	/** Tiles and shaders are being made */
	isBuilding: boolean;
	/** Sixty frames are wanted, and the phone keeps up */
	isSmooth?: boolean;
}

/** Frames a second, null for as many as the screen has */
export function getRate({isPhone, isHome, isPaused, isEntering, isBuilding, isSmooth}: PaceFacts): number | null {
	if (!isPhone) {
		return null;
	}

	if (isPaused) {
		return IdleRate;
	}

	// somebody waits for it: loading goes on in slices, one a frame
	if (isEntering || isHome && isBuilding) {
		return null;
	}

	return isHome ? IdleRate : isSmooth ? SmoothRate : PhoneRate;
}

/** From 55 frames on the picture may get richer, under 40 lighter (partmoor `quality`). This many: it stays as it is */
const Neither = 1000 / 47;
const EasyWork = 1000 / 55;

/**
 * Milliseconds this frame would have taken without the limit, for the picture quality: by themselves thirty frames look like a slow device (#843).
 * On the beat it is never slow. It is fast with as much time to spare as before the limit, and no sooner: a richer picture is also a warmer phone
 * @param gap since the frame before
 * @param load of the last seconds, `card` null where the browser does not tell
 * @param beat milliseconds there are for a frame. With half of them (#1006) everything counts twice: late is as late, and time to spare as much of the whole
 */
export function getFreeTime(gap: number, load: {code: number; card: number | null}, beat: number = Beat): number {
	const times = Beat / beat;

	if (gap > beat + Slack) {
		return gap * times;
	}

	const work = Math.max(load.code, load.card ?? 0, 1) * times;

	return work <= EasyWork ? work : Neither;
}

export type Cover = 'part' | 'all';

/** What lies over the town, by who put it there. Kept here because the page and the game world both know of some */
class Covers {
	private readonly all: Map<object, Cover> = new Map();
	private count: number = 0;

	public set(who: object, cover: Cover | null): void {
		if (cover) {
			this.all.set(who, cover);
		} else {
			this.all.delete(who);
		}
	}

	/** Once in every frame of the game: whether this one is drawn. What is not drawn leaves the last picture where it is */
	public wantsPicture(): boolean {
		if (this.all.size === 0) {
			this.count = 0;

			return true;
		}

		return ![...this.all.values()].includes('all') && this.count++ % PanelEvery === 0;
	}
}

export const covers = new Covers();

/** `?lock=0` lets a phone draw as often as it can, to compare */
const isLockOff = typeof location !== 'undefined' && new URLSearchParams(location.search).get('lock') === '0';

/** A finger is the main pointer. The same question as `isPhone` of engineChoice.ts, which this must not load */
export const isPaced = !isLockOff && typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/** Of the game */
export const gamePace = new FramePace();
