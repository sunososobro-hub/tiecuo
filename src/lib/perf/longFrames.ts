// What the browser itself knows of a long frame (Chrome's "long animation frames"): which script ran and for how long, how long
// layout took, and what is left over. It names what the clocks around our own parts do not see (#598).
// 自己寫 timing：跟 perfRecord 一起，之後搬進 partmoor 的 `timing`

interface Script {
	invoker?: string;
	invokerType?: string;
	sourceFunctionName?: string;
	sourceURL?: string;
	sourceCharPosition?: number;
	duration: number;
	forcedStyleAndLayoutDuration?: number;
}

export interface LongFrame {
	startTime: number;
	duration: number;
	renderStart?: number;
	styleAndLayoutStart?: number;
	scripts?: Script[];
}

const Kept = 200;
const ScriptsSaid = 3;
/** Shorter scripts say nothing of a stall. Milliseconds */
const Least = 5;

/** The last part of an address alone: the rest may hold a place */
const fileName = (url: string): string => url.split(/[?#]/)[0].split('/').pop();

function sayScript({invoker, invokerType, sourceFunctionName, sourceURL, sourceCharPosition, duration, forcedStyleAndLayoutDuration}: Script): string {
	const by = !invoker || invoker.includes('://') ? invokerType || '?' : invoker;
	const at = sourceURL ? ` ${fileName(sourceURL)}:${sourceCharPosition}` : '';
	const layout = forcedStyleAndLayoutDuration >= Least ? `（其中排版 ${Math.round(forcedStyleAndLayoutDuration)}）` : '';

	return `${by}${sourceFunctionName ? ` ${sourceFunctionName}` : ''}${at} ${Math.round(duration)}${layout}`;
}

export function sayLongFrame({startTime, duration, renderStart, styleAndLayoutStart, scripts = []}: LongFrame): string {
	const script = scripts.reduce((sum, one) => sum + one.duration, 0);
	const end = startTime + duration;
	const layout = styleAndLayoutStart ? end - styleAndLayoutStart : 0;
	const named = scripts.filter(one => one.duration >= Least).sort((a, b) => b.duration - a.duration).slice(0, ScriptsSaid);

	return `長幀 ${Math.round(duration)} ms：腳本 ${Math.round(script)}、畫面前 ${Math.round(renderStart ? renderStart - startTime : 0)}、` +
		`排版起到結束 ${Math.round(layout)}${named.length ? `；${named.map(sayScript).join('、')}` : ''}`;
}

export default class LongFrames {
	private readonly frames: LongFrame[] = [];

	/** Nothing where the browser does not tell */
	public constructor() {
		const observer = (globalThis as any).PerformanceObserver;

		if (!observer?.supportedEntryTypes?.includes('long-animation-frame')) {
			return;
		}

		new observer((list: {getEntries(): LongFrame[]}) => this.add(list.getEntries())).observe({type: 'long-animation-frame'});
	}

	/** Only the longest are kept: they are the ones that are asked for */
	public add(frames: LongFrame[]): void {
		this.frames.push(...frames);

		if (this.frames.length > Kept) {
			this.frames.sort((a, b) => b.duration - a.duration);
			this.frames.length = Kept / 2;
		}
	}

	/** The one that shares the most time with this stretch, in the clock of `performance.now()` */
	public during(from: number, to: number): LongFrame | null {
		let best: LongFrame = null;
		let most = 0;

		for (const frame of this.frames) {
			const shared = Math.min(to, frame.startTime + frame.duration) - Math.max(from, frame.startTime);

			if (shared > most) {
				most = shared;
				best = frame;
			}
		}

		return best;
	}
}
