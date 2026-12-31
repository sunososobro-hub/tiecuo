import '../../../../partmoor/dash.js';
import {isHudHidden} from "../../firstVersion";
import {isDebugMode} from "../../debug";
import {compassMarks} from "../../../lib/game/compass";
import styles from './DeskHud.scss';

export interface DeskStatus {
	day: number;
	/** The clock of the story, 12:26 */
	time: string;
	/** Out of 100, both */
	food: number;
	stamina: number;
	meals: number;
	wound: 'none' | 'bite' | 'cut';
	/** Game days until the wound ends it */
	woundDays: number;
	isHungry: boolean;
	held: string;
	isGun: boolean;
	/** Metres from home */
	away: number;
	atHome: boolean;
	/** Degrees clockwise from north, for the compass strip */
	heading: number;
}

interface Presses {
	onEat: () => void;
	onSwitch: () => void;
	onSwing: () => void;
	onDetails: () => void;
}

/**
 * The walking person's panels on a computer's screen (#300): how one is doing at the lower left, the hands at the lower
 * right, the day and the way home under the small map. The panels are partmoor's `dash`. Phones keep theirs (#271).
 */
export default class DeskHud {
	private readonly me: PartmoorDash;
	private readonly hands: PartmoorDash;
	private readonly where: PartmoorDash;
	/** The thin compass strip at the top edge (#380): cardinal marks sliding past a centre notch */
	private readonly compass = document.createElement('div');
	private readonly compassMarks: HTMLSpanElement[] = [];
	private lastHeading = NaN;

	public constructor({onEat, onSwitch, onSwing, onDetails}: Presses) {
		this.me = Partmoor.createDash({
			edge: 'bottom', x: 16, y: 40, layout: 'column', className: `${styles.panel} ${styles.me}`,
			items: [
				{key: 'day', value: 1, press: onDetails, draw: (box: HTMLElement, day: number): void => {
					box.innerHTML = `<small>DAY</small><strong>${String(day).padStart(2, '0')}</strong>`;
				}},
				{key: 'food', label: '飽足', max: 100, unit: '%', value: 100},
				{key: 'stamina', label: '體力', max: 100, unit: '%', value: 100},
				{key: 'wound', value: '', hidden: true},
				{key: 'meal', value: '', hint: 'G', press: onEat}
			]
		});
		this.hands = Partmoor.createDash({
			edge: 'bottom', side: 'right', x: 16, y: 40, layout: 'column', className: `${styles.panel} ${styles.hands}`,
			items: [
				{key: 'held', value: '', hint: 'X', press: onSwitch},
				{key: 'swing', value: '', hint: '滑鼠左鍵', press: onSwing}
			]
		});
		this.where = Partmoor.createDash({
			side: 'right', x: 16, y: 120, layout: 'column', className: `${styles.panel} ${styles.where}`,
			items: [{key: 'time', value: ''}, {key: 'home', value: ''}]
		});
		this.compass.className = styles.compass;
		this.compass.setAttribute('aria-hidden', 'true');

		for (let i = 0; i < 5; i++) {
			const mark = document.createElement('span');
			this.compassMarks.push(mark);
			this.compass.append(mark);
		}

		const notch = document.createElement('i');
		notch.className = styles.compassNotch;
		this.compass.append(notch);
		document.body.append(this.compass);
		this.hide();
	}

	/** Asked every frame; the marks only move when the heading does */
	private showCompass(heading: number): void {
		if (Math.abs(heading - this.lastHeading) < 0.1) {
			return;
		}

		this.lastHeading = heading;
		const marks = compassMarks(heading);

		this.compassMarks.forEach((span, i) => {
			const mark = marks[i];

			if (!mark) {
				span.style.display = 'none';
				return;
			}

			span.style.display = '';
			span.textContent = mark.label;
			span.style.left = `${50 + mark.at * 48}%`;
			span.className = mark.isNorth ? styles.compassNorth : '';
		});
	}

	/** Asked every frame: the part only touches the page when a value changed. Null takes the panels away */
	public show(status: DeskStatus | null): void {
		document.body.classList.toggle('desk-hud', status !== null && !isHudHidden);

		if (!status || isHudHidden) {
			this.hide();
			return;
		}

		const {day, time, food, stamina, meals, wound, woundDays, isHungry, held, isGun, away, atHome, heading} = status;
		this.compass.style.display = '';
		this.showCompass(heading);
		const days = woundDays.toFixed(1);
		const warnings = [
			wound === 'bite' && `⚠ 被咬傷（${days} 天後變身）　☣ ${days}d`,
			wound === 'cut' && `⚠ 割傷（${days} 天內要上藥）`,
			isHungry && (meals > 0 ? '⚠ 快餓昏了' : '⚠ 快餓昏了，沒東西吃')
		].filter(Boolean).join('\n');

		this.me.set({day, food, stamina, wound: warnings, meal: `🍱 吃・乾糧 x${meals}`});
		this.me.show('wound', warnings !== '');
		this.hands.set({held, swing: isGun ? '射擊' : '揮擊'});
		this.where.set({time: `DAY ${day} · ${time}`, home: atHome ? '🏠 在家' : `🏠 離家 ${Math.round(away)} m`});
		// ?debug is for looking at the map: how the player is doing stays away (#1084)
		this.me.hidden = isDebugMode;
		this.hands.hidden = this.where.hidden = false;
	}

	public hide(): void {
		document.body.classList.remove('desk-hud');
		this.me.hidden = this.hands.hidden = this.where.hidden = true;
		this.compass.style.display = 'none';
		this.lastHeading = NaN;
	}
}
