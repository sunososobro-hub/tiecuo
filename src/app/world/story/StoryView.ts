/** The phone's news and what a neighbour says, as plain boxes over the map. Same look as `/street/` */
export default class StoryView {
	private readonly news = StoryView.box('top:48px;right:12px;width:min(300px,78vw);background:#f7f5efee;color:#1d2529');
	private readonly speech = StoryView.box('bottom:96px;left:50%;transform:translateX(-50%);max-width:82vw;background:#000c;color:#fff');
	private readonly timer = StoryView.box('bottom:48px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:6px 12px;background:#000c;color:#ffd27a');
	private readonly timers = new Map<HTMLElement, number>();
	private readonly body = StoryView.box('bottom:160px;left:50%;transform:translateX(-50%);width:max-content;max-width:92vw;text-align:center;pointer-events:auto;background:#000c;color:#fff');
	private readonly bodyText = document.createElement('span');
	/** Set by whoever runs the game: the button or G was pressed */
	public onEat: () => void = () => {};
	/** The button or H was pressed at home */
	public onHome: () => void = () => {};
	private readonly homeButton = document.createElement('button');
	/** The button or J was pressed beside a home */
	public onSearch: () => void = () => {};
	private readonly searchButton = document.createElement('button');

	public constructor() {
		this.news.className = 'story-news';
		this.speech.className = 'story-speech';
		this.body.className = 'story-body';
		const button = document.createElement('button');
		button.textContent = '吃（G）';
		button.style.cssText = 'margin-left:12px;padding:6px 14px;font:inherit;cursor:pointer';
		button.addEventListener('click', () => {
			this.onEat();
			button.blur();
		});
		this.homeButton.style.cssText = button.style.cssText;
		this.homeButton.style.display = 'none';
		this.homeButton.addEventListener('click', () => {
			this.onHome();
			this.homeButton.blur();
		});
		this.searchButton.style.cssText = this.homeButton.style.cssText;
		this.searchButton.addEventListener('click', () => {
			this.onSearch();
			this.searchButton.blur();
		});
		this.body.append(this.bodyText, button, this.homeButton, this.searchButton);
		window.addEventListener('keydown', e => {
			const typing = e.target instanceof HTMLInputElement;

			if (e.code === 'KeyG' && !e.repeat && !typing && this.body.style.display !== 'none') {
				this.onEat();
			}

			const atHome = this.body.style.display !== 'none' && this.homeButton.style.display !== 'none';

			if (e.code === 'KeyH' && !e.repeat && !typing && !e.ctrlKey && !e.metaKey && atHome) {
				this.onHome();
			}

			const canSearch = this.body.style.display !== 'none' && this.searchButton.style.display !== 'none';

			if (e.code === 'KeyJ' && !e.repeat && !typing && !e.ctrlKey && !e.metaKey && canSearch) {
				this.onSearch();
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

	/** The button that only shows at home; null takes it away */
	public showHome(label: string | null): void {
		this.homeButton.style.display = label === null ? 'none' : 'inline-block';

		if (label !== null && this.homeButton.textContent !== label) {
			this.homeButton.textContent = label;
		}
	}

	/** The button that only shows beside a home with something to find; null takes it away */
	public showSearch(label: string | null): void {
		this.searchButton.style.display = label === null ? 'none' : 'inline-block';

		if (label !== null && this.searchButton.textContent !== label) {
			this.searchButton.textContent = label;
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

	/** Stays up as long as there is a text; asked every frame, so only a change touches the page */
	public countdown(text: string | null): void {
		if (this.timer.textContent !== (text ?? '')) {
			this.timer.textContent = text ?? '';
		}

		this.timer.style.display = text ? 'block' : 'none';
	}

	public hide(): void {
		this.news.style.display = this.speech.style.display = this.timer.style.display = this.body.style.display = 'none';
	}
}
