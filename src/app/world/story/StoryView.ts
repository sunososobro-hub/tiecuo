import type {Goods, ShopView} from "../../../lib/game/foraging";

const ShopKeys: [Goods, string][] = [['food', 'T'], ['water', 'Y'], ['medicine', 'B']];

/** The phone's news and what a neighbour says, as plain boxes over the map. Same look as `/street/` */
export default class StoryView {
	private readonly news = StoryView.box('z-index:40;top:48px;right:12px;width:min(300px,78vw);background:#f7f5efee;color:#1d2529');
	private readonly speech = StoryView.box('bottom:96px;left:50%;transform:translateX(-50%);max-width:82vw;background:#000c;color:#fff');
	private readonly timer = StoryView.box('bottom:48px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:6px 12px;background:#000c;color:#ffd27a');
	private readonly timers = new Map<HTMLElement, number>();
	private readonly body = StoryView.box('bottom:160px;left:50%;transform:translateX(-50%);width:max-content;max-width:92vw;text-align:center;pointer-events:auto;background:#000c;color:#fff');
	private readonly bodyText = document.createElement('span');
	private readonly placeText = document.createElement('span');
	/** Set by whoever runs the game: the button or G was pressed */
	public onEat: () => void = () => {};
	/** The same for a button at a shop, or T, Y, U for food, water and medicine */
	public onTake: (goods: Goods) => void = () => {};
	private readonly shop = document.createElement('div');
	private readonly shopText = document.createElement('span');
	private readonly takeButtons = ShopKeys.map(([goods]) => StoryView.button('', () => this.onTake(goods)));
	/** The button or H was pressed at home */
	public onHome: () => void = () => {};
	private readonly homeButton = StoryView.button('', () => this.onHome());
	/** The button or J was pressed beside a home */
	public onSearch: () => void = () => {};
	private readonly searchButton = StoryView.button('', () => this.onSearch());

	/** Buttons that come and go with what can be done right now, by their key */
	private readonly actions = new Map<string, {button: HTMLButtonElement; run: () => void}>();

	public constructor() {
		this.news.className = 'story-news';
		this.speech.className = 'story-speech';
		this.timer.className = 'story-timer';
		this.body.className = 'story-body';
		// on a phone these stand at the top, apart from the buttons (SurvivalDash.scss)
		this.bodyText.className = 'story-numbers';
		this.placeText.className = 'story-place';
		this.homeButton.style.display = 'none';
		this.shop.style.cssText = 'display:none;margin-top:8px';
		this.shop.append(this.shopText, ...this.takeButtons);
		this.body.append(this.bodyText, this.placeText, StoryView.button('吃（G）', () => this.onEat()), this.homeButton, this.searchButton, this.shop);
		window.addEventListener('keydown', e => {
			const typing = e.target instanceof HTMLInputElement;

			if (e.repeat || typing || this.body.style.display === 'none') {
				return;
			}

			if (e.code === 'KeyG') {
				this.onEat();
			} else if (ShopKeys.some(([, key]) => e.code === `Key${key}`) && !e.ctrlKey && !e.metaKey) {
				this.onTake(ShopKeys.find(([, key]) => e.code === `Key${key}`)[0]);
			} else if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey && this.homeButton.style.display !== 'none') {
				this.onHome();
			}

			const action = !e.ctrlKey && !e.metaKey && this.actions.get(e.code);

			if (action && action.button.style.display !== 'none') {
				action.run();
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

	/** The shop one stands at, a line under the player's numbers; null when there is none */
	public showShop(offer: ShopView | null): void {
		this.shop.style.display = offer ? 'block' : 'none';

		if (offer && this.shopText.textContent !== offer.text) {
			this.shopText.textContent = offer.text;
		}

		ShopKeys.forEach(([goods, key], i) => {
			const button = this.takeButtons[i];
			const found = offer?.buttons.find(b => b.goods === goods);
			const label = found && `${found.label}（${key}）`;
			button.style.display = found ? 'inline-block' : 'none';

			if (found && button.textContent !== label) {
				button.textContent = label;
			}
		});
	}

	/** Darkness over the map, warmer beside a lit lamp */
	private readonly dusk = StoryView.box('inset:0;z-index:5;padding:0;border-radius:0');

	public showNight(night: boolean, lit: boolean): void {
		this.dusk.style.display = night ? 'block' : 'none';
		const colour = lit ? 'rgba(60, 36, 8, 0.3)' : 'rgba(6, 10, 28, 0.55)';

		if (this.dusk.style.backgroundColor !== colour) {
			this.dusk.style.backgroundColor = colour;
		}
	}

	/** A button under the player's numbers, with its key; a null label takes it away */
	public showAction(key: string, label: string | null, run: () => void): void {
		let action = this.actions.get(`Key${key}`);

		if (!action) {
			if (label === null) {
				return;
			}

			const made = {button: null as HTMLButtonElement, run};
			made.button = StoryView.button('', () => made.run());
			this.body.insertBefore(made.button, this.shop);
			this.actions.set(`Key${key}`, action = made);
		}

		action.run = run;
		action.button.style.display = label === null ? 'none' : 'inline-block';
		const text = `${label}（${key}）`;

		if (label !== null && action.button.textContent !== text) {
			action.button.textContent = text;
		}
	}

	/** The player's own numbers, then home and what is carried; null hides them */
	public showBody(text: string | null, place = ''): void {
		this.body.style.display = text === null ? 'none' : 'block';

		if (text !== null && this.bodyText.textContent !== text) {
			this.bodyText.textContent = text;
		}

		if (this.placeText.textContent !== place) {
			this.placeText.textContent = place;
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
		this.dusk.style.display = 'none';
	}
}
