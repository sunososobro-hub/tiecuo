// Everything of 「猜地點」 (#1100) that is on the screen while playing. It is told only what may be seen: the place of a
// question is not given to it before the guess is in.

import '../../../../partmoor/share.js';
import GuessMap, {Views} from "./GuessMap";
import {copyText, describeGuessScore, GuessRound, LatLon, totalRate, toGuessScore} from "../../../lib/game/guess";
import type {Area} from "../../../lib/game/taiwanMap";
import type {GuessPlace} from "./GuessBoard";
import {getCoverName} from "../../title";
import styles from './Guess.scss';

export interface GuessActions {
	pin: (pin: LatLon) => void;
	send: () => void;
	next: () => void;
	again: () => void;
	retry: () => void;
	leave: () => void;
}

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, name = '', text = ''): HTMLElementTagNameMap[K] => {
	const made = document.createElement(tag);
	made.className = name;
	made.textContent = text;

	return made;
};

const describeKm = (km: number): string => km < 1 ? `${Math.round(km * 1000)} 公尺` : `${km.toFixed(km < 10 ? 1 : 0)} 公里`;

export default class GuessScreen {
	private readonly root = element('div', `guess-root ${styles.root}`);
	private readonly cover = element('div', styles.cover);
	private readonly clock = element('div', styles.clock);
	private readonly board = element('div', styles.board);
	private readonly panel = element('div', styles.panel);
	private readonly zooms = element('div', styles.zooms);
	public readonly map = new GuessMap();

	public constructor(private readonly actions: GuessActions) {
		const zooms = this.zooms;
		const small = (label: string, press: () => void): void => {
			const button = element('button', '', label);
			button.addEventListener('click', press);
			zooms.append(button);
		};
		small('＋', () => this.map.zoom(1.8));
		small('－', () => this.map.zoom(1 / 1.8));

		for (const [name, box] of Object.entries(Views)) {
			small(name, () => this.map.show(box));
		}

		const field = element('div', styles.field);
		field.append(this.map.canvas, zooms, element('small', styles.source, '界線：內政部國土測繪中心'));
		this.board.append(field, this.panel);
		const credit = element('small', styles.credit, '© OpenStreetMap contributors');
		this.root.append(this.cover, this.clock, this.board, credit);
		document.body.append(this.root);
		// the dock, the gear, the small map and all else of the game would tell where one is
		document.documentElement.classList.add('is-guess');
		this.map.onPin = (pin): void => actions.pin(pin);
	}

	public setAreas(areas: readonly Area[]): void {
		this.map.setAreas(areas);
	}

	private only(shown: HTMLElement): void {
		for (const part of [this.cover, this.clock, this.board]) {
			part.hidden = part !== shown;
		}

		// looking about with the mouse may have taken the pointer: the map and the buttons need it
		if (shown !== this.clock && document.pointerLockElement) {
			document.exitPointerLock();
		}
	}

	private button(label: string, press: () => void, isMain = false): HTMLButtonElement {
		const button = element('button', isMain ? styles.main : '', label);
		button.addEventListener('click', press);

		return button;
	}

	public loading(round: number, rounds: number): void {
		this.only(this.cover);
		this.cover.replaceChildren(
			element('strong', '', `第 ${round} / ${rounds} 題`), element('span', '', '找地方中…'),
			this.button('回首頁', this.actions.leave)
		);
	}

	public failed(): void {
		this.only(this.cover);
		this.cover.replaceChildren(
			element('span', '', '地圖載不下來，等一下再試。'),
			this.button('再試一次', this.actions.retry, true), this.button('回首頁', this.actions.leave)
		);
	}

	public looking(left: number, canWalk: boolean): void {
		this.only(this.clock);
		const text = `${canWalk ? '走走看看' : '記住這裡'}　${Math.ceil(left)}`;

		if (this.clock.textContent !== text) {
			this.clock.textContent = text;
		}
	}

	public guessing(round: number, rounds: number, hasPin: boolean): void {
		if (!hasPin) {
			this.map.pin = null;
			this.map.answer = null;
		}

		this.only(this.board);
		const send = this.button('確定', this.actions.send, true);
		send.disabled = !hasPin;
		this.panel.replaceChildren(
			element('strong', '', `第 ${round} / ${rounds} 題`),
			element('span', '', '剛才在哪？在地圖上點一下'),
			send
		);

		if (!hasPin) {
			this.map.inset = 0;
			this.map.show(Views['本島']);
		}
	}

	public shown(round: GuessRound, place: string, number: number, rounds: number): void {
		this.only(this.board);
		this.map.inset = this.zooms.offsetTop + this.zooms.offsetHeight;
		this.map.pin = round.guess;
		this.map.answer = round.answer;
		this.panel.replaceChildren(
			element('strong', '', `命中率 ${Math.round(round.rate)}%`),
			element('span', '', `在${place}`),
			element('span', '', `差 ${describeKm(round.km)}`),
			this.button(number >= rounds ? '看總成績' : '下一題', this.actions.next, true)
		);
		// after the panel: the canvas has its size by now
		requestAnimationFrame(() => this.map.showBoth());
	}

	/** @param placed the place on the list, once it is known; null when it is not on it */
	public done(rounds: readonly GuessRound[], places: readonly string[], placed: Promise<GuessPlace | null>): void {
		this.only(this.cover);
		const list = element('ol', styles.results);
		rounds.forEach((round, i) => list.append(element('li', '', `${places[i]}　${Math.round(round.rate)}%`)));
		const copy = this.button('複製成績', (): void => {
			Partmoor.copyText(copyText(getCoverName(), rounds)).then(isDone => copy.textContent = isDone ? '已複製' : '複製不了');
		});
		this.cover.replaceChildren(
			element('strong', '', `總${describeGuessScore(toGuessScore(totalRate(rounds.map(r => r.rate))))}`), list, this.ranking(placed),
			this.button('再玩一局', this.actions.again, true), copy, this.button('回首頁', this.actions.leave)
		);
	}

	/** The line of the list: the place, and a name for it if one likes */
	private ranking(placed: Promise<GuessPlace | null>): HTMLElement {
		const box = element('form', styles.rank);
		const said = element('span', '', '排行榜：送出中…');
		box.append(said);
		placed.then(place => {
			if (!place) {
				said.textContent = '連不上排行榜，這局沒記上';
				return;
			}

			const text = `猜地點排行榜第 ${place.rank} 名（最好 ${describeGuessScore(place.best)}）`;
			const input = element('input');
			input.maxLength = 10;
			input.placeholder = '留名字（最多 10 個字）';
			input.value = place.name;
			const send = element('button', '', '留名字');
			said.textContent = text;
			box.append(input, send);
			box.addEventListener('submit', e => {
				e.preventDefault();
				const name = input.value.trim();

				if (!name || send.disabled) {
					return;
				}

				send.disabled = true;
				place.rename(name).then(problem => {
					said.textContent = problem || text;
					send.textContent = problem ? '留名字' : '已留名';
					send.disabled = !problem;
				});
			});
			input.addEventListener('input', () => send.disabled = false);
		});

		return box;
	}
}
