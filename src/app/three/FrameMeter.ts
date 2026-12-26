const Every = 1000;

/** `?fps` on the address: how fast it draws, in a corner. The same for both engines, so that they can be compared on a phone */
export default class FrameMeter {
	private readonly element: HTMLElement;
	private readonly times: number[] = [];
	private last: number = 0;
	private shownAt: number = 0;

	public constructor() {
		this.element = document.createElement('div');
		this.element.id = 'frame-meter';
		this.element.style.cssText = 'position:fixed;z-index:80;left:50%;bottom:max(8px,env(safe-area-inset-bottom));' +
			'transform:translateX(-50%);padding:6px 10px;border-radius:6px;background:#1d2529d9;color:#f5f2ea;' +
			'font:13px/1.4 system-ui,sans-serif;pointer-events:none;white-space:nowrap';
		document.body.append(this.element);
	}

	/** @param getNote what the engine says about itself */
	public update(now: number, getNote: () => string): void {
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
		this.element.textContent = `${getNote()} · 每秒 ${Math.round(1000 / average)} 格 · 最慢 ${Math.round(slow)} 毫秒`;
	}
}

export function summarize(times: number[]): {average: number; slow: number} {
	const sorted = [...times].sort((a, b) => a - b);

	return {
		average: times.reduce((sum, time) => sum + time, 0) / times.length,
		slow: sorted[sorted.length - 1]
	};
}
