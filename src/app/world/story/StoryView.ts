/** The phone's news and what a neighbour says, as plain boxes over the map. Same look as `/street/` */
export default class StoryView {
	private readonly news = StoryView.box('top:48px;right:12px;width:min(300px,78vw);background:#f7f5efee;color:#1d2529');
	private readonly speech = StoryView.box('bottom:96px;left:50%;transform:translateX(-50%);max-width:82vw;background:#000c;color:#fff');
	private readonly timer = StoryView.box('bottom:48px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:6px 12px;background:#000c;color:#ffd27a');
	private readonly timers = new Map<HTMLElement, number>();

	private static box(style: string): HTMLDivElement {
		const box = document.createElement('div');
		box.style.cssText = `position:fixed;z-index:20;display:none;pointer-events:none;padding:12px 14px;border-radius:12px;font:15px/1.5 sans-serif;${style}`;
		document.body.appendChild(box);

		return box;
	}

	private show(box: HTMLDivElement, seconds: number): void {
		box.style.display = 'block';
		clearTimeout(this.timers.get(box));
		this.timers.set(box, window.setTimeout(() => box.style.display = 'none', seconds * 1000));
	}

	public showNews(kind: string, text: string, clock: string): void {
		const title = document.createElement('b');
		title.textContent = `${kind}　${clock}`;
		title.style.cssText = 'display:block;font-size:12px;color:#a3301f';
		this.news.replaceChildren(title, text);
		this.show(this.news, 9);
	}

	public say(line: string): void {
		this.speech.textContent = `「${line}」`;
		this.show(this.speech, 4);
	}

	/** Stays up as long as there is a text; asked every frame, so only a change touches the page */
	public countdown(text: string | null): void {
		if (this.timer.textContent !== (text ?? '')) {
			this.timer.textContent = text ?? '';
		}

		this.timer.style.display = text ? 'block' : 'none';
	}

	public hide(): void {
		this.news.style.display = this.speech.style.display = this.timer.style.display = 'none';
	}
}
