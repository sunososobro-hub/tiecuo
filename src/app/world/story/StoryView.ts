/** The phone's news and what a neighbour says, as plain boxes over the map. Same look as `/street/` */
export default class StoryView {
	private readonly news = StoryView.box('top:48px;right:12px;width:min(300px,78vw);background:#f7f5efee;color:#1d2529');
	private readonly speech = StoryView.box('bottom:96px;left:50%;transform:translateX(-50%);max-width:82vw;background:#000c;color:#fff');
	private readonly timers = new Map<HTMLElement, number>();
	private readonly body = StoryView.box('bottom:20px;left:50%;transform:translateX(-50%);white-space:nowrap;pointer-events:auto;background:#000c;color:#fff');
	private readonly bodyText = document.createElement('span');
	/** Set by whoever runs the game: the button or G was pressed */
	public onEat: () => void = () => {};

	public constructor() {
		const button = document.createElement('button');
		button.textContent = '吃（G）';
		button.style.cssText = 'margin-left:12px;padding:6px 14px;font:inherit;cursor:pointer';
		button.addEventListener('click', () => {
			this.onEat();
			button.blur();
		});
		this.body.append(this.bodyText, button);
		window.addEventListener('keydown', e => {
			const typing = e.target instanceof HTMLInputElement;

			if (e.code === 'KeyG' && !e.repeat && !typing && this.body.style.display !== 'none') {
				this.onEat();
			}
		});
	}

	/** The player's own numbers; null hides them */
	public showBody(text: string | null): void {
		this.body.style.display = text === null ? 'none' : 'block';

		if (text !== null && this.bodyText.textContent !== text) {
			this.bodyText.textContent = text;
		}
	}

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

	public hide(): void {
		this.news.style.display = this.speech.style.display = this.body.style.display = 'none';
	}
}
