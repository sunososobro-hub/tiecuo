// Sixty frames on a phone (#1006), unless the player fixes thirty (#1026): what the screen can show evenly, and going back to thirty when the phone cannot keep up.
// Which frames are drawn is partmoor's `pace` (framePace.ts); when sixty are too many is for the game to say (#885).
import {Beat, isPaced, PhoneRate, ShortestSmoothGap, SmoothRate} from "./framePace";

/** Frames the screen's own pace is read from */
const BatchSize = 31;
/** Less than so much of the frames in a second: that second did not keep up */
const EnoughFrames = 0.85;
/** So many seconds more that did not keep up than did. The picture quality has had its turn by then: it gets lighter after three */
const TooMany = 12;
/** Milliseconds: one second is judged at a time; a longer hole is a hidden tab; what was just built has to settle */
const WindowTime = 1000;
const LongestGap = 1000;
const SettleTime = 1000;

/** How far apart sixty frames are on this screen. 90, 144 and 165 Hz have no even sixty, the next even pace below is 45, 48 and 55 */
export class ScreenBeat {
	private last: number = null;
	private gaps: number[] = [];
	public beat: number = 1000 / SmoothRate;

	/** In every frame of the screen, also those that are left out */
	public see(time: number): void {
		const gap = time - this.last;
		const isFirst = this.last === null;
		this.last = time;

		if (isFirst || gap <= 0 || this.gaps.push(gap) < BatchSize) {
			return;
		}

		const middle = this.gaps.sort((a, b) => a - b)[BatchSize >> 1];
		// the clock is a little uneven, on average it is right; frames that were missed are left out
		const alike = this.gaps.filter(gap => Math.abs(gap - middle) < middle / 4);
		const usual = alike.reduce((sum, gap) => sum + gap, 0) / alike.length;
		this.gaps = [];

		// Longer ones may be a slow page as well as a slow screen: then what was seen before still holds
		if (usual < ShortestSmoothGap) {
			this.beat = Math.ceil(ShortestSmoothGap / usual) * usual;
		}
	}
}

/** Tells when it has been too slow for too long. A single hitch, or the map being built, does not count */
export class KeepUp {
	private ms: number = 0;
	private frames: number = 0;
	private behind: number = 0;
	private settling: number = SettleTime;

	/**
	 * Once in every frame that is drawn
	 * @param gap since the frame before, milliseconds
	 * @param beat what it should have been
	 * @param isBusy it need not keep up just now
	 * @returns true when it is time to give up
	 */
	public tick(gap: number, beat: number, isBusy: boolean): boolean {
		if (isBusy || !(gap > 0) || gap > LongestGap) {
			this.ms = this.frames = 0;
			this.settling = SettleTime;

			return false;
		}

		if (this.settling > 0) {
			this.settling -= gap;

			return false;
		}

		this.ms += gap;
		++this.frames;

		if (this.ms < WindowTime) {
			return false;
		}

		const isBehind = this.frames * beat < this.ms * EnoughFrames;
		this.behind = Math.max(0, this.behind + (isBehind ? 1 : -1));
		this.ms = this.frames = 0;

		return this.behind >= TooMany;
	}
}

export class SmoothMode {
	private isWanted: boolean = false;
	private isBack: boolean = false;
	private screen: ScreenBeat = new ScreenBeat();
	private keepUp: KeepUp = new KeepUp();
	/** Went back to thirty by itself, at any time since the page was opened */
	public hasFallen: boolean = false;

	/** The setting is on 「自動」. Fixed at thirty and back again by hand it gets another try, by itself it never does */
	public want(isWanted: boolean): void {
		if (isWanted === this.isWanted) {
			return;
		}

		this.isWanted = isWanted;
		this.isBack = false;
		this.screen = new ScreenBeat();
		this.keepUp = new KeepUp();
	}

	public get isOn(): boolean {
		return this.isWanted && !this.isBack;
	}

	/** Milliseconds from one frame of the game to the next */
	public get beat(): number {
		return this.isOn ? this.screen.beat : Beat;
	}

	public see(time: number): void {
		if (this.isOn) {
			this.screen.see(time);
		}
	}

	/** Once in every frame that is drawn. True in the one in which it goes back to thirty */
	public tick(gap: number, isBusy: boolean): boolean {
		if (!this.isOn || !this.keepUp.tick(gap, this.beat, isBusy)) {
			return false;
		}

		return this.isBack = this.hasFallen = true;
	}

	/** Frames a second that can be reached, for the record */
	public get limit(): number {
		return this.isOn ? Math.round(1000 / this.beat) : PhoneRate;
	}

	/** For the record */
	public get note(): string {
		if (this.isOn) {
			const even = this.limit < SmoothRate - 1 ? '，這個螢幕要平均只能到這裡' : '';

			return `自動${even}，${this.hasFallen ? '退回過 30，又重新打開' : '沒有退回過'}`;
		}

		const fell = this.hasFallen ? '退回過' : '沒有退回過';

		return this.isWanted ? `自動，60 撐不住，${fell}` : `固定 30，${fell}`;
	}
}

/** Of the game. A computer has no limit, so nothing to choose either */
export const smooth = new SmoothMode();

/** What the record says of the limit */
export const getLimit = (): number | null => isPaced ? smooth.limit : null;
