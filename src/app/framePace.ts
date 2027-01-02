// How often a phone draws (#843). Without a limit it works as hard as it can all the time and gets hot; thirty steady frames are enough.
// A computer draws as often as its screen, as before. Which frames are drawn is counted by partmoor's pace (#885); here are this game's numbers.

import '../../partmoor/pace.js';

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

/**
 * At sixty a screen has few frames to choose from. On the beat of a clock 90 Hz would come after one, two, one, two of them; so it is
 * always the first one that is far enough from the last: every second, or every third
 */
const Evenly = {minGapMs: ShortestSmoothGap};

/** Which of the screen's frames are drawn. Asked once in each of them */
export class FramePace {
	private readonly pace = Partmoor.createPace({slackMs: Slack});
	/** Milliseconds there are for a frame of the game */
	public beat: number = Beat;

	/** Milliseconds between the last two that were drawn, by the clock of the browser's frames. 0 for the first */
	public get gap(): number {
		return this.pace.gap;
	}

	/**
	 * @param time of the browser's frame, milliseconds
	 * @param rate frames a second, null for all of them
	 */
	public take(time: number, rate: number | null): boolean {
		return this.pace.take(time, rate, rate === SmoothRate ? Evenly : null);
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

/** From 55 frames on the picture may get richer, under 40 lighter (partmoor `quality`). The middle of these two, 47: it stays as it is */
const Neither = {lowFps: 39, highFps: 55};

/**
 * Milliseconds this frame would have taken without the limit, for the picture quality: by themselves thirty frames look like a slow device (#843).
 * On the beat it is never slow. It is fast with as much time to spare as before the limit, and no sooner: a richer picture is also a warmer phone
 * @param gap since the frame before
 * @param load of the last seconds, `card` null where the browser does not tell
 * @param beat milliseconds there are for a frame. With half of them (#1006) everything counts twice: late is as late, and time to spare as much of the whole
 */
export function getFreeTime(gap: number, load: {code: number; card: number | null}, beat: number = Beat): number {
	const times = Beat / beat;
	// nothing measured yet counts as fast
	const work = Math.max(load.code, load.card ?? 0, 1) * times;

	return Partmoor.freeTime(gap * times, PhoneRate, {code: work, card: null}, {...Neither, slackMs: Slack * times});
}

const cover = Partmoor.createPace({under: PanelEvery});

/** What lies over the town, by who put it there. Kept here because the page and the game world both know of some */
export const covers = {
	/** 'part' of it can still be seen, 'all' nothing, null: gone again */
	set: cover.cover,
	/** Once in every frame of the game: whether this one is drawn. What is not drawn leaves the last picture where it is */
	wantsPicture: cover.wantsPicture
};

/** `?lock=0` lets a phone draw as often as it can, to compare */
const isLockOff = typeof location !== 'undefined' && new URLSearchParams(location.search).get('lock') === '0';

/** A finger is the main pointer. The same question as `isPhone` of engineChoice.ts, which this must not load */
export const isPaced = !isLockOff && typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/** Of the game */
export const gamePace = new FramePace();
