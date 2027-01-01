// Who is on the island of the scenery mode (#1194), where, when and what they do: the rules. The people themselves are in
// src/resources/reserved/town/folk.json, in the island's own meters: x to the east, y above the sea, z to the south

/** One of the island: stands or sits at `at`, or goes along `line` */
export interface Folk {
	/** x, y, z and where to: 0 south, a quarter round east */
	at?: number[];
	/**
	 * x, z, y and, where a stop is made, for how many seconds and where to. Back and forth, or round and round with `round`.
	 * What is done at a stop is `do`
	 */
	line?: number[][];
	round?: number;
	/** Meters a second */
	speed?: number;
	/** Of the way along `line`, or of the round of `do`, at the beginning. 0 to 1 */
	start?: number;
	/** Seconds ahead in the round of `do`: of two who talk one begins when the other is done */
	shift?: number;
	/** Of the day, from and to; past midnight if the second is less. Without it always */
	hours?: number[];
	/** One of `FolkPoses` */
	do?: string;
	/** What the arms do in walking */
	carry?: string;
	/** `male` or `female` and `young`, `middle` or `old` */
	who: string;
	/** The same number is always the same person */
	seed: number;
	/** Of the height of a grown one */
	small?: number;
	/** `robe` or `kasaya` over everything */
	wear?: string;
	bald?: number;
	/** What is in the hands and on the head, by its name in `FolkThings` */
	holds?: string[];
	name?: string;
	/** What is said to whoever comes near, or the name of a list in `lines` */
	says?: string[] | string;
	/** One of many: only so many of them are shown at once */
	crowd?: number;
}

export interface FolkFile {
	lines: Record<string, string[]>;
	people: Folk[];
}

export const Ages: Record<string, number> = {young: 0.2, middle: 0.5, old: 0.85};
const WalkingPace = 1.1;

/** Whether somebody is out at this hour, 0 to 24 */
export function isOut({hours}: Pick<Folk, 'hours'>, hour: number): boolean {
	if (!hours) {
		return true;
	}

	const [from, to] = hours;

	return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** The hour of the day in Taiwan, 0 to 24. `time`: milliseconds since 1970 */
export const getHour = (time: number): number => (time / 3600000 + 8) % 24;

interface Leg {
	/** Seconds after which it is over, from the beginning of the way */
	until: number;
	seconds: number;
	from: number[];
	to: number[];
	/** Somebody stands there */
	isStop: boolean;
}

/** A way with its stops, as a round of so many seconds */
export interface Round {
	legs: Leg[];
	seconds: number;
}

export function planRound({line, round, speed = WalkingPace}: Pick<Folk, 'line' | 'round' | 'speed'>): Round {
	const legs: Leg[] = [];
	// there and back: the two ends are passed once
	const points = round ? [...line, line[0]] : [...line, ...line.slice(0, -1).reverse()];
	let until = 0;

	points.slice(1).forEach((to, i) => {
		const from = points[i];

		for (const [seconds, isStop] of [[from[3] ?? 0, true], [Math.hypot(to[0] - from[0], to[1] - from[1]) / speed, false]] as [number, boolean][]) {
			if (seconds > 0) {
				until += seconds;
				legs.push({until, seconds, from, to, isStop});
			}
		}
	});

	return {legs, seconds: until};
}

export interface FolkPlace {
	x: number;
	y: number;
	z: number;
	turn: number;
	isWalking: boolean;
}

/** Where somebody is who set out `time` seconds ago */
export function getPlace({legs, seconds}: Round, time: number): FolkPlace {
	const into = (time % seconds + seconds) % seconds;
	const {until, seconds: long, from, to, isStop} = legs.find(leg => leg.until > into) ?? legs[legs.length - 1];
	const share = isStop ? 0 : 1 - (until - into) / long;
	const ahead = Math.atan2(to[0] - from[0], to[1] - from[1]);

	return {
		x: from[0] + (to[0] - from[0]) * share, z: from[1] + (to[1] - from[1]) * share, y: from[2] + (to[2] - from[2]) * share,
		turn: isStop ? from[4] ?? ahead : ahead, isWalking: !isStop
	};
}

/** The middle of where somebody is to be found and how far from it, for who is asked about at all */
export function getReach({at, line}: Folk): {x: number; z: number; radius: number} {
	const points = at ? [[at[0], at[2]]] : line;
	const [xs, zs] = [0, 1].map(i => points.map(point => point[i]));
	const [x, z] = [xs, zs].map(values => (Math.min(...values) + Math.max(...values)) / 2);

	return {x, z, radius: Math.max(...points.map(point => Math.hypot(point[0] - x, point[1] - z)))};
}

/**
 * Which of the bodies there are somebody has: of their sex and nearest to their age. Phones have fewer bodies, and no old ones
 * @returns an index of `bodies`
 */
export function pickBody(who: string, seed: number, bodies: {sex: string; age: number}[]): number {
	const [sex, age] = who.split(' ');
	const own = bodies.map((body, index) => ({index, body})).filter(({body}) => body.sex === sex);
	const fitting = own.length ? own : bodies.map((body, index) => ({index, body}));
	const off = ({body}: {body: {age: number}}): number => Math.abs(body.age - (Ages[age] ?? Ages.middle));
	const least = Math.min(...fitting.map(off));
	const best = fitting.filter(one => off(one) < least + 0.01);

	return best[seed % best.length].index;
}
