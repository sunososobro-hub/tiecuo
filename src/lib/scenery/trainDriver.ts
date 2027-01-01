// Who drives the scenery train while one sits in it (#1283): only which pedal, and when. The driving itself stays
// partmoor's `rail`. Meters along the line and m/s, `way` 1 towards its far end

import {ClosedAfter} from "~/lib/scenery/trainDoors";

/** Share of the brakes used for a stop: the whole of them would throw one off the seat. 估 */
const Gentle = 0.55;
/** m/s below what may be driven from where on the power comes back: in between it rolls */
const Slack = 0.3;
/** Meters beside the mark that are a stop at it */
const Near = 0.3;
/** Seconds it takes to shut the doors, the beeps before it with them */
const Shutting = ClosedAfter + 0.4;
/** Meters before a stop from which on it is announced */
const Soon = 300;

export interface Stop {name: string; distance: number}

export interface Pedals {
	/** 1 and -1 along the line, as the keys of somebody who drives */
	throttle: number;
	handbrake: boolean;
}

export default class TrainDriver {
	public way: 1 | -1 = 1;
	/** Where it goes, or stands with its doors open */
	private target: number = 0;
	private isOpen: boolean = false;
	private wait: number = 0;

	/**
	 * @param stops from the near end of the line to the far one, two or more
	 * @param braking what the brakes give, m/s²
	 * @param dwell seconds at every stop
	 */
	public constructor(private readonly stops: Stop[], private readonly braking: number, private readonly dwell: number) {
	}

	/** Somebody got in, the middle of the train at d */
	public begin(d: number): void {
		const here = this.stops.findIndex(stop => Math.abs(stop.distance - d) < Near);

		if (here >= 0) {
			this.open(here);
			return;
		}

		const ahead = this.stops.map((stop, i) => ({i, far: (stop.distance - d) * this.way})).filter(({far}) => far > 0)
			.sort((a, b) => a.far - b.far)[0];

		this.isOpen = false;
		this.target = ahead?.i ?? (this.way > 0 ? this.stops.length - 1 : 0);
	}

	private open(stop: number): void {
		this.target = stop;
		this.isOpen = true;
		this.wait = this.dwell;
	}

	/** The stop it stands at with its doors open, or null on the way */
	public get standing(): Stop | null {
		return this.isOpen ? this.stops[this.target] : null;
	}

	/** Are the doors to be open: not in the last moments before it goes */
	public get isOpenFor(): boolean {
		return this.isOpen && this.wait > Shutting;
	}

	/** Does it turn round where it stands */
	public get isLast(): boolean {
		return this.isOpen && !this.stops[this.target + this.way];
	}

	/** The stop it goes to, or will go to from here */
	public get next(): Stop {
		return this.stops[!this.isOpen ? this.target : this.target + (this.isLast ? -this.way : this.way)];
	}

	public isSoon(d: number): boolean {
		return !this.isOpen && Math.abs(this.next.distance - d) < Soon;
	}

	/** One frame: the middle of the train is at d and goes at `speed`, under 0 towards the near end */
	public step(d: number, speed: number, seconds: number): Pedals {
		if (this.isOpen) {
			this.wait -= seconds;

			if (this.wait > 0) {
				return {throttle: 0, handbrake: true};
			}

			if (this.isLast) {
				this.way = -this.way as 1 | -1;
			}

			this.target += this.way;
			this.isOpen = false;
		}

		const left = (this.stops[this.target].distance - d) * this.way;
		const pace = speed * this.way;

		if (Math.abs(left) < Near && Math.abs(pace) < 0.01) {
			this.open(this.target);

			return {throttle: 0, handbrake: true};
		}

		// as fast as the gentle brakes can still bring to a stop at the mark
		const most = Math.sqrt(2 * this.braking * Gentle * Math.max(0, left));

		return {throttle: pace < most - Slack ? this.way : 0, handbrake: pace > most};
	}
}
