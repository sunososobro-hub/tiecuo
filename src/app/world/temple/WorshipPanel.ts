import '../../../../partmoor/buttons.js';

// The page's part of worshipping at the temple of the island (#1033): a column of buttons under the right thumb, a line
// of what happened, and the poem of a lot. Keys 1 to 5 on a computer

export type Choice = 'incense' | 'kneel' | 'jiao' | 'lot' | 'leave';

const Choices: [Choice, string][] = [['incense', '上香'], ['kneel', '跪拜'], ['jiao', '擲筊'], ['lot', '抽籤'], ['leave', '離開']];
const Box = 'position:fixed;z-index:30;color:#fff;font-family:sans-serif;border-radius:10px;background:rgba(20,17,13,.78);';
const Button = 'display:block;width:100%;min-height:40px;margin-top:5px;border:0;border-radius:8px;cursor:pointer;' +
	'background:rgba(255,255,255,.16);color:#fff;font:600 16px sans-serif;touch-action:none;';

export default class WorshipPanel {
	private readonly menu = document.createElement('div');
	private readonly title = document.createElement('div');
	private readonly line = document.createElement('div');
	private readonly card = document.createElement('div');
	private readonly buttons: HTMLButtonElement[] = [];
	private isBusy: boolean = false;

	public constructor(private readonly choose: (choice: Choice) => void) {
		this.menu.style.cssText = Box + 'right:12px;bottom:12px;width:112px;padding:6px 8px 8px;display:none;';
		this.menu.className = 'worship-menu';
		this.title.style.cssText = 'text-align:center;font:700 14px sans-serif;';
		this.menu.append(this.title);

		Choices.forEach(([choice, label], i) => {
			const button = this.createButton(window.matchMedia('(pointer: coarse)').matches ? label : `${i + 1} ${label}`,
				() => this.pick(choice));

			button.dataset.worship = choice;
			this.buttons.push(button);
			this.menu.append(button);
		});

		this.line.style.cssText = Box + 'left:50%;top:12%;transform:translateX(-50%);padding:6px 16px;font:600 18px sans-serif;' +
			'white-space:nowrap;pointer-events:none;display:none;';
		this.card.style.cssText = Box + 'left:50%;top:50%;transform:translate(-50%,-50%);padding:12px 26px;text-align:center;' +
			'font:600 19px/1.6 serif;white-space:nowrap;display:none;';
		document.body.append(this.menu, this.line, this.card);
		Partmoor.guardTouch([this.menu, this.card], {during: 'walking'});

		window.addEventListener('keydown', e => {
			const choice = Choices[Number(e.code.replace(/^Digit/, '')) - 1];

			if (choice && this.isOpen && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
				this.pick(choice[0]);
			}
		});
	}

	private createButton(label: string, run: () => void): HTMLButtonElement {
		const button = document.createElement('button');

		button.textContent = label;
		button.style.cssText = Button;
		// not `click`: phones send none for a second finger
		Partmoor.press(button, {up: ({cancelled}) => !cancelled && run()});
		button.addEventListener('click', e => e.detail === 0 && run());
		return button;
	}

	private pick(choice: Choice): void {
		// leaving is always possible; the rest waits for what is going on
		if (choice === 'leave' || !this.isBusy) {
			this.choose(choice);
		}
	}

	public get isOpen(): boolean {
		return this.menu.style.display !== 'none';
	}

	public open(name: string): void {
		this.title.textContent = name;
		this.menu.style.display = 'block';
		this.say('');
		this.setBusy(false);
	}

	public close(): void {
		this.menu.style.display = 'none';
		this.card.style.display = 'none';
		this.say('');
	}

	public setBusy(isBusy: boolean): void {
		this.isBusy = isBusy;
		this.buttons.forEach(button => button.style.opacity = isBusy && button.dataset.worship !== 'leave' ? '.45' : '1');
	}

	public say(text: string): void {
		this.line.textContent = text;
		this.line.style.display = text ? 'block' : 'none';
	}

	public showPoem(number: number, lines: string[]): void {
		const close = this.createButton('收起', () => this.card.style.display = 'none');

		this.card.replaceChildren(...[`第 ${number} 籤`, ...lines].map(text => {
			const row = document.createElement('div');

			row.textContent = text;
			return row;
		}), close);
		this.card.style.display = 'block';
	}

	public hidePoem(): void {
		this.card.style.display = 'none';
	}
}
