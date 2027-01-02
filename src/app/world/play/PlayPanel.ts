import '../../../../partmoor/buttons.js';

// The page's part of what one does on the island (#1033, #1194): a column of buttons under the right thumb, a line of what
// happened, a card to read, and a slip to write on. Keys 1 to 9 on a computer

/** What a button does, by its name, and what is written on it */
export type Choice = [name: string, label: string];

/** A lot, a stone, a board: lines in large letters, and what is to be said about them below */
export interface Card {
	title: string;
	/** In large letters, each on a line of its own */
	lines?: string[];
	/** In small ones: a heading, or none, and what it says */
	rows?: [string, string][];
	/** Another card behind this one: the word on its button */
	more?: {label: string; card: Card};
}

/** What is asked for on a slip */
export interface Slip {
	title: string;
	hint?: string;
	/** What stands there until something is written, and is taken if nothing is */
	sample: string;
	/** To pick from: a tap fills it in */
	ready?: string[];
	/** For whom, or for what: one of them goes with the words */
	kinds?: string[];
	most?: number;
	ok: string;
}

const Box = 'position:fixed;z-index:30;color:#fff;font-family:sans-serif;border-radius:10px;background:rgba(20,17,13,.78);';
const Button = 'display:block;width:100%;min-height:40px;margin-top:5px;border:0;border-radius:8px;cursor:pointer;' +
	'background:rgba(255,255,255,.16);color:#fff;font:600 16px sans-serif;touch-action:manipulation;';
const Chip = 'min-height:36px;padding:4px 12px;border:0;border-radius:18px;cursor:pointer;color:#fff;font:15px sans-serif;touch-action:manipulation;';
const Plain = 'rgba(255,255,255,.16)';
const Picked = '#a3361f';
const MostLetters = 20;
const LineSeconds = 5;

/** The name of the button that is always there: nothing is ever lost by going */
export const Leave = 'leave';

const isTouch = (): boolean => window.matchMedia('(pointer: coarse)').matches;

function create(tag: string, style: string, text: string = ''): HTMLElement {
	const element = document.createElement(tag);

	element.style.cssText = style;
	element.textContent = text;
	return element;
}

export default class PlayPanel {
	private readonly menu = create('div', Box + 'right:12px;bottom:12px;width:124px;max-height:calc(100% - 24px);overflow-y:auto;' +
		'padding:6px 8px 8px;box-sizing:border-box;display:none;');
	private readonly line = create('div', Box + 'left:50%;top:12%;transform:translateX(-50%);padding:6px 16px;font:600 18px/1.35 sans-serif;' +
		'max-width:min(88vw,30em);width:max-content;box-sizing:border-box;text-align:center;pointer-events:none;display:none;');
	private readonly card = create('div', Box + 'left:50%;top:50%;transform:translate(-50%,-50%);padding:12px 22px;text-align:center;' +
		'max-width:min(90vw,26em);max-height:88vh;overflow-y:auto;box-sizing:border-box;width:max-content;display:none;');
	private readonly slip = create('div', Box + 'left:50%;top:50%;transform:translate(-50%,-50%);width:min(92vw,24em);max-height:90vh;' +
		'overflow-y:auto;box-sizing:border-box;padding:12px 16px 14px;background:rgba(20,17,13,.92);display:none;');
	private choices: Choice[] = [];
	private buttons: HTMLElement[] = [];
	private choose: (choice: string) => void = () => {};
	private isBusy: boolean = false;
	private lineUntil: number = 0;

	public constructor() {
		this.menu.className = 'worship-menu';
		this.line.className = 'play-line';
		this.card.className = 'play-card';
		this.slip.className = 'play-slip';
		document.body.append(this.menu, this.line, this.card, this.slip);
		Partmoor.guardTouch([this.menu], {during: 'walking'});
		// what is typed is not walked, and a finger on a card turns its page and not the head
		['keydown', 'keyup', 'touchstart', 'touchmove'].forEach(name => (
			[this.card, this.slip].forEach(element => element.addEventListener(name, e => e.stopPropagation(), {passive: true}))
		));

		window.addEventListener('keydown', e => {
			if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) {
				return;
			}

			if (e.code === 'Escape') {
				this.hideCard();
			}

			const choice = this.choices[Number(e.code.replace(/^Digit/, '')) - 1];

			if (choice && this.isOpen) {
				// else the 1 that asks for the slip is the first thing written on it
				e.preventDefault();
				this.pick(choice[0]);
			}
		});
	}

	private createButton(label: string, run: () => void, style: string = Button): HTMLElement {
		const button = create('button', style, label);

		// not `click`: phones send none for a second finger
		Partmoor.press(button, {up: ({cancelled}) => !cancelled && run()});
		button.addEventListener('click', e => e.detail === 0 && run());
		return button;
	}

	private pick(choice: string): void {
		// leaving is always possible; the rest waits for what is going on
		if (choice === Leave || !this.isBusy) {
			this.choose(choice);
		}
	}

	public get isOpen(): boolean {
		return this.menu.style.display !== 'none';
	}

	/** Somebody reads or writes */
	public get isReading(): boolean {
		return this.card.style.display !== 'none' || this.slip.style.display !== 'none';
	}

	/** @param choices what can be done here. Leaving comes by itself */
	public open(name: string, choices: Choice[], choose: (choice: string) => void, leave: string = '離開'): void {
		const title = create('div', 'text-align:center;font:700 14px sans-serif;', name);

		this.choices = [...choices, [Leave, leave]];
		this.choose = choose;
		this.buttons = this.choices.map(([choice, label], i) => {
			const button = this.createButton(isTouch() ? label : `${i + 1} ${label}`, () => this.pick(choice),
				Button + 'touch-action:none;' + (choices.length > 5 ? 'min-height:36px;' : ''));

			button.dataset.worship = choice;
			return button;
		});
		this.menu.replaceChildren(title, ...this.buttons);
		this.menu.style.display = 'block';
		this.setBusy(false);
	}

	public close(): void {
		this.menu.style.display = 'none';
		this.hideCard();
	}

	public setBusy(isBusy: boolean): void {
		this.isBusy = isBusy;
		this.buttons.forEach(button => button.style.opacity = isBusy && button.dataset.worship !== Leave ? '.45' : '1');
	}

	/** `small`: a second line in small letters. It goes by itself unless it is to `stay` */
	public say(text: string, small: string = '', stay: boolean = false): void {
		this.line.replaceChildren(text);

		if (small) {
			this.line.append(create('div', 'font:14px/1.4 sans-serif;opacity:.85;', small));
		}

		this.line.style.display = text ? 'block' : 'none';
		this.lineUntil = text && !stay ? performance.now() + LineSeconds * 1000 : Infinity;
	}

	public update(): void {
		if (performance.now() > this.lineUntil) {
			this.say('');
		}
	}

	public show(card: Card): void {
		const {title, lines = [], rows = [], more} = card;
		const close = this.createButton('收起', () => this.hideCard());

		this.card.replaceChildren(
			create('div', 'font:700 18px/1.6 serif;color:#f0cf8a;', title),
			...lines.map(text => create('div', 'font:600 19px/1.6 serif;', text)),
			...rows.map(([head, text]) => {
				const row = create('div', 'margin-top:6px;text-align:left;font:15px/1.55 sans-serif;');

				if (head) {
					row.append(create('span', 'color:#f0cf8a;margin-right:.6em;', head));
				}

				row.append(text);
				return row;
			}),
			...more ? [this.createButton(more.label, () => this.show(more.card))] : [], close
		);
		this.card.scrollTop = 0;
		this.card.style.display = 'block';
	}

	/** A list of things to tap, in rows that wrap */
	public list(title: string, items: [string, () => void][]): void {
		const row = create('div', 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:8px;');

		row.append(...items.map(([label, run]) => this.createButton(label, () => {
			this.hideCard();
			run();
		}, Chip + `min-height:42px;background:${Plain};`)));
		this.card.replaceChildren(
			create('div', 'font:700 18px/1.6 serif;color:#f0cf8a;', title), row, this.createButton('收起', () => this.hideCard())
		);
		this.card.style.display = 'block';
	}

	/** @param done is told what was written, and one of `kinds` if there are any */
	public ask({title, hint, sample, ready = [], kinds = [], most = MostLetters, ok}: Slip, done: (text: string, kind: string) => void): void {
		const input = document.createElement('input');
		let kind = kinds[0] ?? '';

		input.type = 'text';
		input.maxLength = most;
		input.placeholder = sample;
		// 16 px: a phone would enlarge the page for anything smaller
		input.style.cssText = 'width:100%;box-sizing:border-box;min-height:42px;margin-top:8px;padding:6px 10px;border:0;border-radius:8px;' +
			'background:#f4e6c2;color:#3a1f12;font:16px sans-serif;';

		const addChips = (labels: string[], run: (label: string) => void, isPicked: (label: string) => boolean): HTMLElement => {
			const row = create('div', 'display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;');
			const chips = labels.map(label => this.createButton(label, () => {
				run(label);
				paint();
			}, Chip));
			const paint = (): void => chips.forEach((chip, i) => chip.style.background = isPicked(labels[i]) ? Picked : Plain);

			paint();
			row.append(...chips);
			return row;
		};
		const finish = (): void => {
			this.hideCard();
			done(Array.from(input.value.trim() || sample).slice(0, most).join(''), kind);
		};

		input.addEventListener('keydown', e => {
			if (!e.isComposing && e.key === 'Enter') {
				finish();
			} else if (!e.isComposing && e.key === 'Escape') {
				this.hideCard();
			}
		});
		this.slip.replaceChildren(
			create('div', 'text-align:center;font:700 18px/1.5 serif;color:#f0cf8a;', title),
			...hint ? [create('div', 'font:14px/1.5 sans-serif;opacity:.85;', hint)] : [],
			...kinds.length ? [addChips(kinds, label => kind = label, label => label === kind)] : [],
			...ready.length ? [addChips(ready, label => input.value = label, label => label === input.value)] : [],
			input, this.createButton(ok, finish, Button + `background:${Picked};`), this.createButton('取消', () => this.hideCard())
		);
		this.slip.style.display = 'block';

		if (!isTouch()) {
			input.focus();
		}
	}

	/** What is read or written is put away */
	public hideCard(): void {
		this.card.style.display = 'none';
		this.slip.style.display = 'none';
		(document.activeElement as HTMLElement)?.blur?.();
	}
}
