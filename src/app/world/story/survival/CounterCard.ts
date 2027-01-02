import '../../../../../partmoor/buttons.js';
import styles from './Counter.scss';

export interface CardButton {
	/** The key of a computer for it, as in KeyboardEvent.code without "Key" */
	key: string;
	title: string;
	/** Under the title */
	note: string;
	/** Colors the note */
	level?: string;
	/** Null: it is only there to be read */
	run: (() => void) | null;
	/** The key is one of the dock (ActionDock.ts), which hears it by itself */
	isDocked?: boolean;
}

export interface CardView {
	title: string;
	aside: string;
	note: string;
	/** To be read before one chooses: above the buttons (W4) */
	lead?: string;
	buttons: CardButton[];
	/** A bar under the title, 0..1 (W5) */
	meter?: number;
	/** What is to be read at the top and the buttons at the bottom: whoever stands there is seen between them (W5) */
	isSplit?: boolean;
}

/**
 * What a shop or a filling station has, seen from the door (#1148, W3). The status line and the buttons of the dock are
 * put away in the first version (#380), and this has to be read by everybody: a card of its own
 */
export default class CounterCard {
	private readonly card = document.createElement('section');
	private readonly title = document.createElement('b');
	private readonly aside = document.createElement('span');
	private readonly shelves = document.createElement('div');
	private readonly lead = document.createElement('p');
	private readonly note = document.createElement('p');
	private readonly meter = document.createElement('i');
	private readonly tank = document.createElement('div');
	/** The words the card had when it was last measured */
	private measured: string = '';
	private readonly buttons: Map<string, {element: HTMLButtonElement; title: Text; note: HTMLElement; run: (() => void) | null; isDocked: boolean}> = new Map();

	public constructor() {
		const head = document.createElement('header');
		const words = document.createElement('div');

		words.className = styles.words;
		this.meter.className = styles.meter;
		this.card.className = styles.card;
		this.card.dataset.survival = 'counter';
		this.shelves.className = styles.shelves;
		head.append(this.title, this.aside);
		words.append(head, this.meter, this.lead);
		this.card.append(words, this.shelves, this.note);
		this.tank.className = styles.tank;
		this.tank.dataset.survival = 'tank';
		this.tank.append(document.createElement('span'), document.createElement('i'), document.createElement('span'));
		this.card.hidden = this.tank.hidden = true;
		Partmoor.guardTouch([this.shelves], {during: 'walking'});
		document.body.append(this.card, this.tank);

		window.addEventListener('keydown', e => {
			if (!this.card.hidden && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) {
				const button = this.buttons.get(e.code.replace(/^Key/, ''));

				if (button && !button.element.hidden && !button.isDocked) {
					button.run?.();
				}
			}
		});
	}

	/** Asked every frame: only a change touches the page */
	private static write(node: Node, text: string): void {
		if (node.textContent !== text) {
			node.textContent = text;
		}
	}

	private create(key: string): HTMLButtonElement {
		const element = document.createElement('button');
		const name = document.createElement('b');
		const title = document.createTextNode('');
		const note = document.createElement('small');
		const hint = document.createElement('kbd');

		element.className = styles.shelf;
		element.dataset.key = key;
		hint.textContent = key;
		name.append(title, hint);
		element.append(name, note);
		this.buttons.set(key, {element, title, note, run: null, isDocked: false});

		const run = (): void => this.buttons.get(key).run?.();
		// not `click`: phones send none for a second finger while the first one holds the stick
		Partmoor.press(element, {up: ({cancelled}) => {
			if (!cancelled) {
				run();
			}
		}});
		element.addEventListener('click', e => {
			if (e.detail === 0) {
				run();
			}
		});
		this.shelves.append(element);

		return element;
	}

	public show(view: CardView | null): void {
		if (this.card.hidden !== (view === null)) {
			this.card.hidden = view === null;
			document.body.classList.toggle('at-counter', view !== null);
		}

		if (this.card.dataset.split !== String(Boolean(view?.isSplit))) {
			this.card.dataset.split = String(Boolean(view?.isSplit));
			document.body.classList.toggle('at-visitor', Boolean(view?.isSplit));
			this.measured = '';
		}

		for (const [key, {element}] of this.buttons) {
			element.hidden = !view?.buttons.some(button => button.key === key);
			element.style.display = element.hidden ? 'none' : '';
		}

		if (!view) {
			return;
		}

		CounterCard.write(this.title, view.title);
		CounterCard.write(this.aside, view.aside);
		CounterCard.write(this.lead, view.lead ?? '');
		CounterCard.write(this.note, view.note);
		this.meter.hidden = view.meter === undefined;
		this.meter.style.setProperty('--meter', (view.meter ?? 0).toFixed(2));

		for (const [at, {key, title, note, level = '', run, isDocked = false}] of view.buttons.entries()) {
			if (!this.buttons.has(key)) {
				this.create(key);
			}

			const button = this.buttons.get(key);
			button.run = run;
			button.isDocked = isDocked;
			button.element.disabled = run === null;

			// they are made once, whichever card had them first
			if (button.element.style.order !== String(at)) {
				button.element.style.order = String(at);
			}

			CounterCard.write(button.title, title);
			CounterCard.write(button.note, note);

			if (button.element.dataset.level !== level) {
				button.element.dataset.level = level;
			}

			(button.element.querySelector('kbd') as HTMLElement).hidden = run === null;
		}

		this.makeRoom();
	}

	/** What is said and what E does stand above the card, however high it is */
	private makeRoom(): void {
		const text = this.card.textContent;

		if (text !== this.measured) {
			this.measured = text;
			const isSplit = this.card.dataset.split === 'true';
			document.body.style.setProperty('--counter', `${(isSplit ? this.shelves : this.card).offsetHeight}px`);
		}
	}

	/** @param share of the tank, on foot of one's own (W4); null for none. @param isOnFoot then it is under the clock */
	public showTank(share: number | null, label: string, note: string, isOnFoot: boolean = false): void {
		this.tank.hidden = share === null;
		this.tank.dataset.foot = String(isOnFoot);

		if (share === null) {
			return;
		}

		const [name, bar, more] = Array.from(this.tank.children) as HTMLElement[];
		CounterCard.write(name, label);
		CounterCard.write(more, note || `${Math.ceil(share * 100)}%`);
		bar.style.setProperty('--tank', share.toFixed(3));
		this.tank.dataset.low = String(share < 0.15);
	}
}
