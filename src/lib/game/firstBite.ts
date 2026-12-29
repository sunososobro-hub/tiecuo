// The first bite of the game of the first of the dead (#860): one thing to do at a time until it is done, for one who is new
// to it, and what those out of breath say. Pure; the numbers are `Tuning.firstBite`
// 自己寫 tutorial：partmoor 的 caption 是定時字幕；這裡照距離換步驟
import type {Human, Hunter, Infection, InfectionWorld} from "./infection";
import type {SavedHunt} from "./island";
import {Tuning} from "./tuning";

export type CoachStep = 'walk' | 'near' | 'bite';

/** Kept in the browser: `Bitten` after the first bite, `Skipped` when the lessons were waved off before it */
export const TaughtKey = 'tiecuo-infect-taught';
export const Bitten = '1';
export const Skipped = 'skip';

/**
 * Has this player ever bitten anybody (#918): not whether the game is a new one. On the island the dead begin with a bite of
 * the player's, so any of them in a kept game tells it as well
 */
export const hasBitten = (taught: string | null, best: string | null, saved: Pick<SavedHunt, 'mine' | 'dead'> | null): boolean => (
	taught === Bitten || Boolean(best) || (saved?.mine ?? 0) > 0 || Boolean(saved?.dead.some(n => n > 0))
);

/** @param far metres to the one to catch. `canBite`: the teeth would find them now */
export const coachStep = (far: number, canBite: boolean): CoachStep => canBite ? 'bite' : far <= Tuning.firstBite.near ? 'near' : 'walk';

export const coachText = (step: CoachStep, isTouch: boolean): string => (
	step === 'walk' ? (isTouch ? '左手推著，往這走' : '按 W 往這走') : step === 'near' ? '再靠近一點' : isTouch ? '按「咬」！' : '點左鍵，咬！'
);

const Puffs = ['好喘啊…跑不動了', '呼…呼…不行了', '腳…腳好軟', '讓我…喘一下'];

/** The next way of saying it */
export function createPuffs(): () => string {
	let next = 0;

	return () => Puffs[next++ % Puffs.length];
}

interface Point {
	x: number;
	z: number;
}

/** The one set out to be caught, and how it goes with them */
export interface Lure {
	/** Until the first bite of a player who has never bitten: another one when this one comes to nothing */
	isFirst: boolean;
	/** Nobody is to be set out any more, or none yet */
	isDone: boolean;
	easy: Human | null;
	/** Seconds since it was set out, out of sight, and walked without coming nearer; the nearest so far, metres */
	age: number;
	blind: number;
	stall: number;
	nearest: number;
	/** Seconds until the next look for a place */
	wait: number;
	/** Given up for another: as easy as before, and off the street once nobody looks */
	leaving: Human[];
}

/** @param isWanted set one out at all: a new game, or no bite yet */
export const createLure = (isFirst: boolean, isWanted: boolean): Lure => ({
	isFirst, isDone: !isWanted, easy: null, age: 0, blind: 0, stall: 0, nearest: Infinity, wait: 0, leaving: []
});

/** The first bite is done, the player's own: the usual rules from here on */
export function endLure(lure: Lure, game: Infection): void {
	if (lure.isFirst) {
		game.humans.forEach(human => delete human.easy);
	}

	Object.assign(lure, {isFirst: false, isDone: true, leaving: []});
	game.first = false;
}

/** Seconds between two looks for a place: they ask the walls a lot */
const LookEvery = 0.5;
/** Radians off straight ahead: the straight way first; those beside the picture, for one who comes later */
const Ahead = [0, 0.25, -0.25, 0.5, -0.5, 0.9, -0.9, 1.6, -1.6, Math.PI];
const Beside = [0.7, -0.7, 0.9, -0.9, 1.2, -1.2, 1.6, -1.6];
/** Shares of `ahead`: nearer where it is narrow */
const Shares = [1, 0.7, 0.45];
/** Boxed in, any way at all will do, right before one if need be */
const Around = Array.from({length: 24}, (_, i) => i / 24 * Math.PI * 2);
const Narrow = [0.7, 0.45, 0.3, 0.2];

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Straight on foot from one to the other, for one who only follows the arrow */
function isWalkable(from: Point, to: Point, world: InfectionWorld): boolean {
	const {scale} = world;
	const count = Math.max(1, Math.ceil(distance(from, to) / (0.5 * scale)));
	let last = from;

	for (let i = 1; i <= count; i++) {
		const at = {x: from.x + (to.x - from.x) * i / count, z: from.z + (to.z - from.z) * i / count};

		if (!world.allows(at.x, at.z) || distance(world.push(last, at.x, at.z, 0.3 * scale), at) > 0.05 * scale) {
			return false;
		}

		last = at;
	}

	const free = world.push(to, to.x, to.z, 0.3 * scale);

	return distance(free, to) < 0.05 * scale;
}

/** Where one may be set out, the best first. A later one comes from beside the picture, else far off in it */
function* spots(me: Hunter, world: InfectionWorld, isLater: boolean, isInView: (at: Point) => boolean): Generator<Point> {
	const at = (turn: number, share: number): Point => {
		const far = Tuning.firstBite.ahead * share * world.scale;

		return {x: me.x + Math.cos(me.yaw + turn) * far, z: me.z + Math.sin(me.yaw + turn) * far};
	};
	const isGood = (spot: Point): boolean => world.allows(spot.x, spot.z) && world.canSee(me, spot) && isWalkable(me, spot, world);

	if (isLater) {
		for (const share of Shares) {
			for (const spot of Beside.map(turn => at(turn, share))) {
				if (!isInView(spot) && isGood(spot)) {
					yield spot;
				}
			}
		}
	}

	const rounds: [number[], number[]][] = [[isLater ? [1.5, ...Shares] : Shares, Ahead], [Narrow, Around]];

	for (const [shares, turns] of rounds) {
		for (const share of shares) {
			for (const spot of turns.map(turn => at(turn, share))) {
				if (isGood(spot)) {
					yield spot;
				}
			}
		}
	}
}

/** Is it time for another one */
function isLost(lure: Lure, game: Infection, me: Hunter, world: InfectionWorld, seconds: number): boolean {
	const {easy} = lure;

	if (!easy || !game.humans.includes(easy)) {
		return true;
	}

	// on the tongue or under the leap already
	if (easy.held) {
		return false;
	}

	const {patience, lost, blind, stall, reach} = Tuning.firstBite;
	const far = distance(me, easy) / world.scale;
	const isSeen = world.canSee(me, easy);
	lure.age += seconds;
	lure.blind = isSeen ? 0 : lure.blind + seconds;

	if (far < lure.nearest - 0.5) {
		[lure.nearest, lure.stall] = [far, 0];
	} else if (me.speed > 0.3) {
		lure.stall += seconds;
	}

	// right before the teeth: there is only the button left to press
	return !(isSeen && far <= reach) && (far > lost || lure.age >= patience || lure.blind >= blind || lure.stall >= stall);
}

/**
 * One step: sets somebody out ahead of the player, the back turned, as soon as there is ground for it. Until the first bite
 * there is always one within reach; who is given up goes back into the counts, so nobody is lost or made up
 * @param isInView the place is on the screen with nothing before it
 */
export function stepLure(
	lure: Lure, game: Infection, street: {place(at: Point, look: number): Human | null; takeBack(one: Human): void},
	me: Hunter, world: InfectionWorld, looks: number, isInView: (at: Point) => boolean, seconds: number, random: () => number = Math.random
): void {
	game.first = lure.isFirst;
	lure.leaving = lure.leaving.filter(one => {
		if (!game.humans.includes(one)) {
			return false;
		}

		if (one.held || isInView(one)) {
			return true;
		}

		street.takeBack(one);

		return false;
	});

	if (lure.isDone || lure.isFirst && !isLost(lure, game, me, world, seconds)) {
		return;
	}

	lure.wait -= seconds;

	if (lure.wait > 0) {
		return;
	}

	lure.wait = LookEvery;

	// a later one wears what the one given up wore: a new look each time would fill the memory of a phone with pictures
	const look = lure.easy?.look ?? Math.floor(random() * looks) % looks;

	for (const at of spots(me, world, lure.easy !== null, isInView)) {
		const one = street.place(at, look);

		if (!one) {
			continue;
		}

		if (lure.easy && game.humans.includes(lure.easy)) {
			// still easy until off the street: fleeing he would scream, and scatter all the others
			lure.leaving.push(lure.easy);
		}

		const heading = Math.atan2(at.x - me.x, at.z - me.z);
		Object.assign(one, {easy: true, mood: 'calm', heading, way: heading, walking: true});
		Object.assign(lure, {easy: one, isDone: !lure.isFirst, age: 0, blind: 0, stall: 0, nearest: Infinity});

		return;
	}
}
