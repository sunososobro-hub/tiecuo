// What one can do on the island of the scenery mode beside walking (#1194): the rules, without the page and the picture. What there is
// to do, where, and every word of it is in src/resources/reserved/town/play.json, the lots in lots.json beside it. In the island's own
// meters: x to the east, y above the sea, z to the south; turns from the south, a quarter round is the east

/** One thing to do at a spot. Which fields count depends on `do`: `Deeds` in src/app/three/islandPlay.ts */
export interface Deed {
	/** On the button, or after E where it is the only one */
	label: string;
	do: string;
	/** What is kept of it is kept under this name */
	key?: string;
	/** Once a day; these words if it was done today */
	again?: string[];
	/** Words, and below them smaller ones. Of several one after another, or any with `any` */
	lines?: string[][];
	any?: number;
	/** Who says them */
	name?: string;
	/** One of `sounds` */
	sound?: string;
	/** What flies from the hand, one of `things`, and how many; where to: x, y, z */
	throws?: string;
	count?: number;
	to?: number[];
	/** What is written: see `Slip` in PlayPanel.ts */
	slip?: {title: string; hint?: string; sample: string; ready?: string[]; kinds?: string[]; samples?: Record<string, string>; most?: number; ok: string};
	/** Lamps: a name in `lamps` */
	lamp?: string;
	card?: {title: string; lines?: string[]; rows?: [string, string][]};
	/** One after another: seconds, words, smaller words */
	steps?: [number, string, string][];
	/** What the body does meanwhile, one of `FolkPoses` */
	pose?: string;
	/** Between these hours only */
	hours?: number[];
	/** Instead of it at other hours */
	shut?: string[];
	/** What is eaten: one of `things`, for so many seconds; `seats`: one sits down to it at the nearest free one */
	thing?: string;
	seconds?: number;
	seats?: EatingSeat[];
	/** A booth of the night market, and what is won there, the best first: for so many points at least */
	booth?: 'balloon' | 'pachinko';
	prizes?: [least: number, name: string][];
}

/** x, height of the ground, z, where to, and where the bowl stands: x, y, z */
export type EatingSeat = [x: number, y: number, z: number, turn: number, bowlX: number, bowlY: number, bowlZ: number];

/** Somewhere to stand and do something */
export interface Spot {
	id: string;
	/** Of the place, over the buttons */
	name: string;
	/** After E; without it that of the only deed */
	label?: string;
	at: number[];
	/** How near one has to be, meters */
	reach: number;
	/** Half the sides of a box around `at` instead, for a long wall */
	box?: number[];
	/** One stands here and looks there while at it: x, z, where to, how far up, radians */
	stand?: number[];
	/** Of moon blocks: how far ahead they land, meters */
	ahead?: number;
	/** And how high over the floor, where there is no cushion. Meters */
	rest?: number;
	/** Which lots are drawn here: a name in lots.json */
	lot?: string;
	deeds: Deed[];
	hours?: number[];
}

/** Somewhere to sit: x, y of what one sits on, z, where to */
export interface Seat {
	at: number[];
	/** One of `seatKinds` */
	kind: string;
	/** Where one gets up to: x, z. Without it where one came from */
	out?: number[];
}

/** One of the eighteen on the mountain */
export interface Stele {
	id: string;
	name: string;
	at: number[];
	lines: string[];
	verse: string;
	from: string;
	seal: string;
	/** The seal of a whole side of the mountain, given at its last one */
	side?: string;
}

export interface PlayFile {
	spots: Spot[];
	seats: Seat[];
	seatKinds: Record<string, {label: string; pose: string; lines: string[][]; /** Breathing is counted */ breath?: number; /** Of the eyes over the seat */ eyes?: number}>;
	steles: Stele[];
	steleEnd: string[];
	places: {name: string; at: number[]}[];
	/** The flames, each x, y, z. `first`: how many burn from the beginning */
	lamps: Record<string, {color: number[]; size: number; at: number[][]; first?: number; hours?: number[]}>;
	scopes: {name: string; at: number[]; eye: number[]}[];
	sights: [name: string, x: number, y: number, z: number][];
	ferry: {line: number[][]; speed: number; stay: number};
	round: {middle: number[]; radius: number; heights: number[]; laps: number; lines: string[][]; /** x, z: all the way round, to the right */ path: number[][]};
	heaps: number[][];
	ponds: {at: number[]; half: number[]}[];
	sounds: Record<string, {path: string; volume: number; rate: number}>;
}

/** What is kept on this device, nowhere else */
export interface PlaySave {
	/** The day a thing was last done, by its key */
	days: Record<string, string>;
	/** What was written, the newest last */
	notes: Record<string, {text: string; kind: string}[]>;
	/** How many lamps one has lit */
	lamps: Record<string, number>;
	/** How often */
	counts: Record<string, number>;
	/** Of the steles */
	seals: string[];
	/** Minutes sat in silence */
	minutes: number;
}

const Key = 'island-play';
const MostNotes = 12;

export const emptySave = (): PlaySave => ({days: {}, notes: {}, lamps: {}, counts: {}, seals: [], minutes: 0});

/** What is kept, with everything there that an older page did not write */
export function readSave(text: string | null): PlaySave {
	try {
		const read = JSON.parse(text);
		const save = emptySave();

		for (const key of ['days', 'notes', 'lamps', 'counts'] as const) {
			if (read?.[key] && typeof read[key] === 'object') {
				Object.assign(save[key], read[key]);
			}
		}

		save.seals = Array.isArray(read?.seals) ? read.seals : [];
		save.minutes = Number(read?.minutes) || 0;
		return save;
	} catch {
		return emptySave();
	}
}

/** A private window may forbid it: then it lasts as long as the page */
export function loadSave(): PlaySave {
	try {
		return readSave(localStorage.getItem(Key));
	} catch {
		return emptySave();
	}
}

export function keepSave(save: PlaySave): void {
	try {
		localStorage.setItem(Key, JSON.stringify(save));
	} catch {
		// nothing is lost but the memory of it
	}
}

/** Of the calendar here and not of the sky: once a day is once a day for whoever plays */
export const getDay = (now: Date): string => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

export function addNote(save: PlaySave, key: string, text: string, kind: string): void {
	save.notes[key] = [...save.notes[key] ?? [], {text, kind}].slice(-MostNotes);
}

/** From the edge of its box, or from its middle. Meters */
const getAway = ({at: [x, , z], box}: Spot, px: number, pz: number): number => (
	box ? Math.hypot(Math.max(0, Math.abs(px - x) - box[0]), Math.max(0, Math.abs(pz - z) - box[1])) : Math.hypot(px - x, pz - z)
);

/** One floor or the next, meters */
const Above = 2.2;

/** The nearest within its reach on this floor */
export function pickSpot(spots: Spot[], x: number, y: number, z: number): Spot | null {
	let found: Spot = null;
	let least = Infinity;

	for (const spot of spots) {
		const away = getAway(spot, x, z);

		if (away <= (spot.box ? 0 : spot.reach) && Math.abs(spot.at[1] - y) < Above && away / spot.reach < least) {
			found = spot;
			least = away / spot.reach;
		}
	}

	return found;
}

export function pickNearest<T extends {at: number[]}>(all: T[], x: number, y: number, z: number, reach: number): T | null {
	let found: T = null;
	let least = reach;

	for (const one of all) {
		const away = Math.hypot(one.at[0] - x, one.at[2] - z);

		if (away <= least && Math.abs(one.at[1] - y) < Above) {
			found = one;
			least = away;
		}
	}

	return found;
}

/** As `walkYaw` has it: 0 to the north, towards +x of the map */
export const toWalkYaw = (turn: number): number => Math.atan2(Math.sin(turn), -Math.cos(turn));

/** The thread of 月老: three holy answers one after another, three rounds a day, and on the third day of asking the last one is kind */
export interface Asking {
	day: string;
	rounds: number;
	streak: number;
	/** Days one has asked since the last thread */
	days: number;
	got: string;
}

export const ThreadRounds = 3;
export const ThreadStreak = 3;

export const beginAsking = (): Asking => ({day: '', rounds: 0, streak: 0, days: 0, got: ''});

/** Another round, or why not */
export function askAgain(asking: Asking, day: string): 'asked' | 'got today' | 'no rounds left' {
	if (asking.day !== day) {
		asking.day = day;
		asking.rounds = 0;
		asking.days++;
	}

	if (asking.got === day) {
		return 'got today';
	}

	if (asking.rounds >= ThreadRounds) {
		return 'no rounds left';
	}

	asking.rounds++;
	asking.streak = 0;
	return 'asked';
}

/** Whether the answer has to be a holy one now */
export const isPitied = ({days, rounds}: Asking): boolean => days >= ThreadRounds && rounds >= ThreadRounds;

export function hearAnswer(asking: Asking, isHoly: boolean): 'more' | 'got' | 'lost' {
	if (!isHoly) {
		return 'lost';
	}

	if (++asking.streak < ThreadStreak) {
		return 'more';
	}

	asking.got = asking.day;
	asking.days = 0;
	return 'got';
}

/** Walking around the great figure, always with it to one's right: how far round one is, and the rounds done */
export class Rounds {
	private angle: number = null;
	private turned: number = 0;
	public laps: number = 0;

	public constructor(private readonly round: PlayFile['round']) {}

	/** @returns whether a round has just been closed. Going back takes back what it gave */
	public walk(x: number, y: number, z: number): boolean {
		const {middle: [mx, mz], radius, heights: [low, high]} = this.round;

		if (Math.hypot(x - mx, z - mz) > radius || y < low || y > high) {
			this.angle = null;
			this.turned = 0;
			this.laps = 0;
			return false;
		}

		const angle = Math.atan2(z - mz, x - mx);
		const step = this.angle === null ? 0 : Math.atan2(Math.sin(angle - this.angle), Math.cos(angle - this.angle));

		this.angle = angle;

		// more than that in one picture is no walking
		if (Math.abs(step) < 0.6) {
			this.turned = Math.max(0, this.turned + step);
		}

		if (this.turned < Math.PI * 2) {
			return false;
		}

		this.turned -= Math.PI * 2;
		this.laps++;
		return true;
	}
}

/** So many meters along a closed path from the point nearest to where one began. x, z each */
export function getAlong(path: number[][], from: number[], walked: number): {x: number; z: number; turn: number} {
	const legs = path.map((a, i) => {
		const b = path[(i + 1) % path.length];

		return {a, b, long: Math.hypot(b[0] - a[0], b[1] - a[1])};
	});
	const away = path.map(([x, z]) => Math.hypot(x - from[0], z - from[1]));
	const whole = legs.reduce((sum, {long}) => sum + long, 0);
	let index = away.indexOf(Math.min(...away));
	let left = walked % whole;

	while (left > legs[index].long) {
		left -= legs[index].long;
		index = (index + 1) % legs.length;
	}

	const {a, b, long} = legs[index];

	return {x: a[0] + (b[0] - a[0]) * left / long, z: a[1] + (b[1] - a[1]) * left / long, turn: Math.atan2(b[0] - a[0], b[1] - a[1])};
}

/** Where the boat is, `time` seconds on: it lies at one end, crosses, lies at the other and comes back */
export function getFerry({line: [[ax, az], [bx, bz]], speed, stay}: PlayFile['ferry'], time: number): {x: number; z: number; turn: number; isMoving: boolean} {
	const cross = Math.hypot(bx - ax, bz - az) / speed;
	const into = time % (2 * (stay + cross));
	const isBack = into >= stay + cross;
	const moved = Math.max(0, into % (stay + cross) - stay) / cross;
	// it sets off and comes in slowly
	const eased = moved * moved * (3 - 2 * moved);
	const share = isBack ? 1 - eased : eased;
	const away = Math.atan2(bx - ax, bz - az);

	return {x: ax + (bx - ax) * share, z: az + (bz - az) * share, turn: isBack ? away + Math.PI : away, isMoving: moved > 0 && moved < 1};
}

/** What the crosshair of a telescope is on. `x`, `y`, `z`: where the eye is; `turn` and `up` as it looks */
export function findSight(sights: PlayFile['sights'], [x, y, z]: number[], turn: number, up: number): {name: string; away: number} | null {
	let found: {name: string; away: number} = null;
	let least = 0.05;

	for (const [name, sx, sy, sz] of sights) {
		const away = Math.hypot(sx - x, sz - z);
		const aside = Math.atan2(sx - x, sz - z) - turn;
		const off = Math.hypot(Math.atan2(Math.sin(aside), Math.cos(aside)), Math.atan2(sy - y, away) - up);

		if (off < least) {
			least = off;
			found = {name, away};
		}
	}

	return found;
}

export interface LotsFile {
	/** The poems, four lines each, by the name of the set; those of 觀音 are in ../temple/fortunes.json */
	poems: Record<string, string[][]>;
	/** What each poem is called */
	titles: Record<string, string[]>;
	sets: Record<string, {
		title: string;
		poems: string;
		/** What they are read for, and for every poem: what it says on the whole, and for each of `about` */
		about: string[];
		said: string[][];
	}>;
}
