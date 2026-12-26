import '../../../partmoor/share.js';
import timing from "~/app/three/timing";

const Every = 1000;

/**
 * `?fps` on the address: how fast it draws, in a corner. The same for both engines, so that they can be compared on a phone.
 * A tap copies the whole record: the slowest frames and what they were busy with
 */
export default class FrameMeter {
	private readonly element: HTMLElement;
	private readonly times: number[] = [];
	private last: number = 0;
	private shownAt: number = 0;

	/** @param getNote what the engine says about itself */
	public constructor(private readonly getNote: () => string) {
		this.element = document.createElement('button');
		this.element.id = 'frame-meter';
		this.element.title = '點一下複製效能紀錄';
		this.element.style.cssText = 'position:fixed;z-index:80;left:50%;bottom:max(8px,env(safe-area-inset-bottom));' +
			'transform:translateX(-50%);padding:6px 10px;border:0;border-radius:6px;background:#1d2529d9;color:#f5f2ea;' +
			'font:13px/1.4 system-ui,sans-serif;max-width:calc(100vw - 16px);cursor:pointer';
		this.element.addEventListener('click', () => this.copy());
		document.body.append(this.element);
		// For tools/preview.mjs
		Object.assign(window, {frameMeter: this, frameTiming: timing});
	}

	public get report(): string {
		return `${this.getNote()}\n${timing.text()}`;
	}

	private async copy(): Promise<void> {
		this.element.textContent = await Partmoor.copyText(this.report) ? '複製好了，貼給我們就行' : '複製失敗';
		this.shownAt = performance.now() + Every;
	}

	public update(now: number): void {
		if (this.last) {
			this.times.push(now - this.last);
		}

		this.last = now;

		if (now - this.shownAt < Every || this.times.length === 0) {
			return;
		}

		const {average, slow} = summarize(this.times);

		this.shownAt = now;
		this.times.length = 0;
		this.element.textContent = `${this.getNote()} · 每秒 ${Math.round(1000 / average)} 格 · 最慢 ${Math.round(slow)} 毫秒`;
	}
}

export function summarize(times: number[]): {average: number; slow: number} {
	return {
		average: times.reduce((sum, time) => sum + time, 0) / times.length,
		slow: times.reduce((slow, time) => Math.max(slow, time), 0)
	};
}
