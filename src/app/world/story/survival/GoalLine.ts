import '../../../../../partmoor/buttons.js';
import type {GoalState} from "../../../../lib/game/story/goals";
import styles from './GoalLine.scss';

/** A computer's key for the list; the letters are all taken, and 1 is the phone */
const Key = 'Digit2';

export interface GoalView {
	/** What to do now; the line under it is in the list */
	text: string;
	/** To where it is: radians clockwise from straight ahead, and how far in words. Null: no place, or not known where */
	way: {turn: number | null; distance: string} | null;
	/** In a car the speed has the middle of the screen */
	isDriving: boolean;
	list: {id: string; text: string; note: string; state: GoalState}[];
}

interface Options {
	/** Before what to do now, and over the list */
	now: string;
	today: string;
	states: Record<GoalState, string>;
}

/** The one thing to do now, always to be read, and what there is to do today behind it (#1148, W7) */
export default class GoalLine {
	private readonly button = document.createElement('button');
	private readonly label = document.createElement('small');
	private readonly text = document.createElement('b');
	private readonly way = document.createElement('span');
	private readonly arrow = document.createElement('i');
	private readonly distance = document.createElement('span');
	private readonly panel = document.createElement('section');
	private readonly list = document.createElement('ol');
	private drawn: string = '';

	public constructor(private readonly options: Options) {
		const head = document.createElement('header');

		head.textContent = options.today;
		this.button.className = styles.line;
		this.button.type = 'button';
		this.button.dataset.survival = 'goal';
		this.button.setAttribute('aria-expanded', 'false');
		this.label.textContent = options.now;
		this.arrow.setAttribute('aria-hidden', 'true');
		this.way.className = styles.way;
		this.way.append(this.arrow, this.distance);
		this.button.append(this.label, this.text, this.way);
		this.panel.className = styles.panel;
		this.panel.dataset.survival = 'goals';
		this.panel.append(head, this.list);
		this.button.hidden = this.panel.hidden = true;

		// not `click`: phones send none for a second finger while the first one holds the stick
		Partmoor.guardTouch([this.button, this.panel], {during: 'walking'});
		[this.button, this.panel].forEach(element => Partmoor.press(element, {up: ({cancelled}) => {
			if (!cancelled) {
				this.toggle();
			}
		}}));
		this.button.addEventListener('click', e => {
			if (e.detail === 0) {
				this.toggle();
			}
		});
		window.addEventListener('keydown', e => {
			if (!this.button.hidden && e.code === Key && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) {
				this.toggle();
			}
		});
		document.body.append(this.button, this.panel);
	}

	private toggle(isOpen: boolean = this.panel.hidden): void {
		this.panel.hidden = !isOpen;
		this.button.setAttribute('aria-expanded', String(isOpen));
	}

	/** Asked every frame: only a change touches the page. Null takes it away */
	public show(view: GoalView | null): void {
		if (this.button.hidden !== (view === null)) {
			this.button.hidden = view === null;
			this.toggle(false);
		}

		if (!view) {
			return;
		}

		this.button.dataset.driving = this.panel.dataset.driving = String(view.isDriving);

		if (this.text.textContent !== view.text) {
			this.text.textContent = view.text;
			// for a moment it stands out: something has been done, or there is something new
			this.button.animate?.([{background: '#8a6a12'}, {background: '#8a6a12', offset: 0.6}, {}], 1800);
		}

		this.way.hidden = view.way === null;

		if (view.way) {
			const {turn, distance} = view.way;
			this.arrow.hidden = turn === null;
			this.arrow.style.transform = `rotate(${((turn ?? 0) * 180 / Math.PI).toFixed(0)}deg)`;

			if (this.distance.textContent !== distance) {
				this.distance.textContent = distance;
			}
		}

		const drawn = JSON.stringify(view.list);

		if (!this.panel.hidden && this.drawn !== drawn) {
			this.drawn = drawn;
			this.list.replaceChildren(...view.list.map(({text, note, state}) => {
				const item = document.createElement('li');
				const [name, mark, more] = ['b', 'em', 'span'].map(tag => document.createElement(tag));

				name.textContent = text;
				mark.textContent = this.options.states[state];
				more.textContent = note;
				item.dataset.state = state;
				item.append(name, mark, more);

				return item;
			}));
		}
	}
}
