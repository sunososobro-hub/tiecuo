import '../../../../../partmoor/buttons.js';
import {getWakeDay, getWaking, SleepNow, Woken} from "../../../../lib/game/story/sleep";
import type {Scenario} from "../../../../lib/game/story/scenario";
import type {SleepWords} from "../../../../lib/game/story/words";
import styles from './Ending.scss';

/** Nothing of the game hears a key while the eyes are shut, or the end is read */
export function keepKeys(isOpen: () => boolean, onKey: (code: string) => void): void {
	window.addEventListener('keydown', e => {
		if (isOpen()) {
			e.stopImmediatePropagation();

			if (!e.repeat) {
				onKey(e.code);
			}
		}
	}, {capture: true});
}

/**
 * The eyes shut (#1148, W8): the clock runs on a dark screen while PeopleSystem goes through the night in the same steps as for one who is
 * awake, only more of them in a frame. What wakes one up is in lib/game/story/sleep.ts
 */
export default class Sleeper {
	private readonly cover = document.createElement('section');
	private readonly clock = document.createElement('b');
	private before: SleepNow = null;
	private wakeDay: number = 0;

	public constructor(private readonly scenario: Scenario, words: SleepWords) {
		const [title, button] = [document.createElement('p'), document.createElement('button')];

		this.cover.className = styles.sleep;
		this.cover.dataset.survival = 'sleep';
		this.cover.hidden = true;
		title.textContent = words.asleep;
		button.type = 'button';
		button.textContent = words.getUp;
		this.cover.append(title, this.clock, button);
		Partmoor.guardTouch([this.cover], {during: 'walking'});
		Partmoor.press(button, {up: ({cancelled}) => {
			if (!cancelled) {
				this.isCalled = true;
			}
		}});
		button.addEventListener('click', () => this.isCalled = true);
		keepKeys(() => this.isAsleep, code => {
			if (['Space', 'Enter', 'Escape', 'KeyB', 'KeyE'].includes(code)) {
				this.isCalled = true;
			}
		});
		document.body.append(this.cover);
	}

	/** Wants to get up */
	private isCalled: boolean = false;

	public get isAsleep(): boolean {
		return this.before !== null;
	}

	/** Seconds of the game in one second */
	public get pace(): number {
		return this.scenario.outbreak.sleep.pace;
	}

	public start(now: SleepNow): void {
		this.before = now;
		this.isCalled = false;
		this.wakeDay = getWakeDay(this.scenario, now.day);
		this.cover.hidden = false;
	}

	/** After every step of the night. Why one is awake now, or null */
	public check(now: SleepNow, clock: string): Woken | null {
		if (!this.isAsleep) {
			return null;
		}

		if (this.clock.textContent !== clock) {
			this.clock.textContent = clock;
		}

		const woken = this.isCalled ? 'self' : getWaking(this.scenario, this.wakeDay, this.before, now);

		if (woken) {
			this.stop();
		}

		return woken;
	}

	public stop(): void {
		this.before = null;
		this.cover.hidden = true;
	}
}
