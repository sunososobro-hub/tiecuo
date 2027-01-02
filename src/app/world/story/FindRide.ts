// 自己寫 找車提示：partmoor 還沒有指方向的提示（partmoor#97），ThreatEdge 只有紅邊、沒有距離
import {describeAway, Pointer} from "~/lib/game/ownRide";
import styles from './FindRide.scss';

/** How long something said stays, seconds */
const SaidFor = 4;

/** Which way and how far the own vehicle is (#1401), at the top of the picture; a mark over it once it is in the picture */
export default class FindRide {
	private readonly pill = document.createElement('div');
	private readonly arrow = document.createElement('i');
	private readonly words = document.createElement('span');
	private readonly mark = document.createElement('div');
	/** What the keys do, for who has no buttons for them */
	private readonly hint = document.createElement('div');
	private said: number = 0;
	private text: string = '';

	public constructor() {
		this.pill.className = styles.find;
		this.pill.dataset.find = '';
		this.pill.setAttribute('role', 'status');
		this.pill.append(this.arrow, this.words);
		this.mark.className = styles.mark;
		this.mark.dataset.findMark = '';
		this.hint.className = styles.hint;
		this.hint.dataset.callHint = '';
		this.pill.hidden = this.mark.hidden = this.hint.hidden = true;
		document.body.append(this.pill, this.mark, this.hint);
	}

	/** Said in the same place for a moment */
	public say(text: string): void {
		this.said = SaidFor;
		this.text = text;
	}

	private write(text: string, turn: number | null): void {
		if (this.words.textContent !== text) {
			this.words.textContent = text;
		}

		this.arrow.hidden = turn === null;
		this.pill.hidden = false;

		if (turn !== null) {
			this.arrow.style.transform = `rotate(${turn.toFixed(2)}rad)`;
		}
	}

	/** Something is being said */
	public get isSaying(): boolean {
		return this.said > 0;
	}

	/**
	 * Asked every frame
	 * @param pointer null: nothing to find
	 * @param at pixels where the vehicle is in the picture, null when it is not in it or needs no mark
	 * @param hints of keys: those that do something now
	 */
	public show(name: string, pointer: Pointer | null, at: {x: number; y: number} | null, hints: string[], seconds: number): void {
		this.said -= seconds;

		if (this.said > 0) {
			this.write(this.text, null);
		} else {
			if (pointer) {
				this.write(`${name} ${describeAway(pointer.away)}`, pointer.turn);
			} else {
				this.pill.hidden = true;
			}
		}

		const isSeen = Boolean(at && at.x > 0 && at.x < window.innerWidth && at.y > 0 && at.y < window.innerHeight);

		this.mark.hidden = !isSeen;

		if (isSeen) {
			this.mark.style.transform = `translate(${at.x.toFixed(0)}px, ${at.y.toFixed(0)}px)`;
		}

		const hint = hints.join('　');

		this.hint.hidden = !hint;

		if (hint && this.hint.textContent !== hint) {
			this.hint.textContent = hint;
		}
	}
}
