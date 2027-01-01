import '../../../../../partmoor/buttons.js';
import type {EndingWords} from "../../../../lib/game/story/words";
import styles from './Ending.scss';
import {keepKeys} from "./Sleeper";

export interface EndingView {
	isWon: boolean;
	title: string;
	lead: string;
	/** What is told of it, line after line */
	rows: {name: string; lines: string[]}[];
}

/** How it ended (#1148, W8): it got light, or the player is dead. What is to be read there is put together by SurvivalGame */
export default class EndingCard {
	private readonly cover = document.createElement('section');
	private readonly title = document.createElement('h2');
	private readonly lead = document.createElement('p');
	private readonly rows = document.createElement('dl');
	private readonly goOn: HTMLButtonElement;
	private readonly again: HTMLButtonElement;

	public constructor(words: EndingWords, onGoOn: () => void, onAgain: () => void) {
		const card = document.createElement('div');
		const buttons = document.createElement('footer');

		this.cover.className = styles.ending;
		this.cover.dataset.survival = 'ending';
		this.cover.hidden = true;
		this.cover.setAttribute('role', 'dialog');
		this.goOn = EndingCard.create(words.goOn, onGoOn);
		this.again = EndingCard.create(words.again, onAgain);
		buttons.append(this.goOn, this.again);
		card.append(this.title, this.lead, this.rows, buttons);
		this.cover.append(card);
		document.body.append(this.cover);
		keepKeys(() => this.isOpen, code => {
			if (code === 'Enter') {
				(this.goOn.hidden ? this.again : this.goOn).click();
			}
		});
	}

	private static create(text: string, run: () => void): HTMLButtonElement {
		const button = document.createElement('button');

		button.type = 'button';
		button.textContent = text;
		button.addEventListener('click', run);

		return button;
	}

	public get isOpen(): boolean {
		return !this.cover.hidden;
	}

	public show({isWon, title, lead, rows}: EndingView): void {
		this.cover.dataset.won = String(isWon);
		this.title.textContent = title;
		this.lead.textContent = lead;
		this.rows.replaceChildren(...rows.flatMap(({name, lines}) => {
			const term = document.createElement('dt');
			term.textContent = name;

			return [term, ...lines.map(line => {
				const text = document.createElement('dd');
				text.textContent = line;

				return text;
			})];
		}));
		this.goOn.hidden = !isWon;
		this.cover.hidden = false;
		document.exitPointerLock?.();
	}

	public hide(): void {
		this.cover.hidden = true;
	}
}
