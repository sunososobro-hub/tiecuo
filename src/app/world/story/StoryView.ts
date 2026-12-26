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
	/** The same for the button or T at a shop */
	public onTake: () => void = () => {};
	private readonly shop = document.createElement('div');
	private readonly shopText = document.createElement('span');
	private readonly takeButton = StoryView.button('拿食物（T）', () => this.onTake());
	/** The button or H was pressed at home */
	public onHome: () => void = () => {};
	private readonly homeButton = StoryView.button('', () => this.onHome());
	/** The button or J was pressed beside a home */
	public onSearch: () => void = () => {};
	private readonly searchButton = StoryView.button('', () => this.onSearch());

	/** The button, R or the locked mouse: hit what is in front */
	public onSwing: () => void = () => {};
	/** The button or X: something else in the hands */
	public onSwitch: () => void = () => {};
	private readonly fight = StoryView.box('right:16px;bottom:calc(150px + env(safe-area-inset-bottom));padding:0;pointer-events:auto;flex-direction:column;align-items:flex-end;gap:8px');
	private readonly swingButton = StoryView.button('揮', () => this.onSwing());
	private readonly switchButton = StoryView.button('', () => this.onSwitch());

	public constructor() {
		this.news.className = 'story-news';
		this.speech.className = 'story-speech';
		this.body.className = 'story-body';
		this.homeButton.style.display = 'none';
		this.shop.style.cssText = 'display:none;margin-top:8px';
		this.shop.append(this.shopText, this.takeButton);
		this.body.append(this.bodyText, StoryView.button('吃（G）', () => this.onEat()), this.homeButton, this.searchButton, this.shop);
		this.fight.className = 'story-fight';
		this.switchButton.style.cssText += ';margin:0;border:0;border-radius:8px;background:#000c;color:#fff';
		this.swingButton.style.cssText += ';margin:0;width:72px;height:72px;border:0;border-radius:50%;background:#000c;color:#fff;font-size:22px;touch-action:manipulation';
		this.fight.append(this.switchButton, this.swingButton);
		// the click that locks the pointer comes before it is locked, so it does not swing
		window.addEventListener('mousedown', e => {
			if (e.button === 0 && document.pointerLockElement && this.body.style.display !== 'none') {
				this.onSwing();
			}
		});
		window.addEventListener('keydown', e => {
			const typing = e.target instanceof HTMLInputElement;

			if (e.repeat || typing || this.body.style.display === 'none') {
				return;
			}

			if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) {
				this.onSwing();
			} else if (e.code === 'KeyX' && !e.ctrlKey && !e.metaKey) {
				this.onSwitch();
			} else if (e.code === 'KeyG') {
				this.onEat();
			} else if (e.code === 'KeyT' && !e.ctrlKey && !e.metaKey) {
				this.onTake();
			} else if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey && this.homeButton.style.display !== 'none') {
				this.onHome();
			}

			const canSearch = this.body.style.display !== 'none' && this.searchButton.style.display !== 'none';

			if (e.code === 'KeyJ' && !e.repeat && !typing && !e.ctrlKey && !e.metaKey && canSearch) {
				this.onSearch();
			}
		});
	}

	private static button(text: string, onClick: () => void): HTMLButtonElement {
		const button = document.createElement('button');
		button.textContent = text;
		button.style.cssText = 'margin-left:12px;padding:6px 14px;font:inherit;cursor:pointer';
		button.addEventListener('click', () => {
			onClick();
			button.blur();
		});

		return button;
	}

	/** The buttons of a fight, with what is in the hands; null takes them away */
	public showFight(held: string | null): void {
		this.fight.style.display = held === null ? 'none' : 'flex';
		const label = `手上：${held}（X）`;

		if (held !== null && this.switchButton.textContent !== label) {
			this.switchButton.textContent = label;
		}
	}

	/** The shop one stands at, a line under the player's numbers; null when there is none */
	public showShop(offer: {text: string; canTake: boolean} | null): void {
		this.shop.style.display = offer ? 'block' : 'none';

		if (offer && this.shopText.textContent !== offer.text) {
			this.shopText.textContent = offer.text;
		}

		this.takeButton.style.display = offer?.canTake ? 'inline-block' : 'none';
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
		this.fight.style.display = 'none';
	}
}
