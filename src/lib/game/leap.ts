// The leap of one who plays the dead (#858): on to one of the living ahead, down on the back with them, and then the
// bite. Pure numbers, map units. Nobody in this mode is a child (every body of `characters.ts` is grown up).
// 自己寫 leap：partmoor 沒有撲人的零件；規則只有這個模式用
import {Human, Infection, InfectionWorld, isSameStorey, scream, Turned, turnOver} from "./infection";
import {layDown} from "./reach";
import {Tuning} from "./tuning";

/** Half of what counts as ahead, radians */
const Half = 0.55;
/** Seconds in the air */
export const AirSeconds = 0.35;
/** Where one comes down, metres short of the middle of the other */
const Short = 0.45;
/** Nearer than this there is no room to leap */
const Least = 1;

interface Point {
	x: number;
	z: number;
	stands?: number;
}

export interface Leap {
	phase: 'idle' | 'leap' | 'pin';
	/** Seconds in this phase */
	time: number;
	/** Seconds until the next */
	rest: number;
	from: Point;
	to: Point;
	prey: Human | null;
}

export interface LeapStep {
	/** Where the player is now */
	at: Point;
	isLanding?: boolean;
	turned?: Turned;
}

export const createLeap = (): Leap => ({phase: 'idle', time: 0, rest: 0, from: null, to: null, prey: null});

const landing = (me: Point, prey: Point, scale: number): Point => {
	const far = Math.hypot(prey.x - me.x, prey.z - me.z);
	const share = Math.max(0, far - Short * scale) / far;

	return {x: me.x + (prey.x - me.x) * share, z: me.z + (prey.z - me.z) * share, stands: me.stands};
};

/** The nearest one ahead with a free way to them. `yaw` 0 looks towards +x */
export function findPrey(game: Infection, me: Point & {yaw: number}, world: InfectionWorld): Human | null {
	const {scale} = world;

	return game.humans.filter(human => {
		const far = Math.hypot(human.x - me.x, human.z - me.z) / scale;
		const turn = Math.atan2(human.z - me.z, human.x - me.x) - me.yaw;

		if (human.held || human.down || far < Least || far > Tuning.game.leapReach || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > Half ||
			!isSameStorey(me, human, scale) || !world.canSee(me, human)) {
			return false;
		}

		// not through a table or a railing
		const to = landing(me, human, scale);
		const got = world.push(me, to.x, to.z, 0.25 * scale);

		return Math.hypot(got.x - to.x, got.z - to.z) < 0.15 * scale && (me.stands !== undefined || world.allows(to.x, to.z));
	}).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0] ?? null;
}

export function startLeap(leap: Leap, game: Infection, me: Point & {yaw: number}, world: InfectionWorld): Human | null {
	const prey = leap.phase === 'idle' && leap.rest === 0 && !game.isOver ? findPrey(game, me, world) : null;

	if (!prey) {
		return null;
	}

	// caught: no more running, and facing whoever comes, to go down on the back
	Object.assign(prey, {held: 'down', refuge: null, goal: null, walking: false, mood: 'flee', heading: Math.atan2(me.x - prey.x, me.z - prey.z)});
	Object.assign(leap, {phase: 'leap', time: 0, from: {x: me.x, z: me.z, stands: me.stands}, to: landing(me, prey, world.scale), prey});

	return prey;
}

/** Broken off: whoever was held gets up and runs */
export function stopLeap(leap: Leap): void {
	if (leap.prey?.held === 'down') {
		delete leap.prey.held;
	}

	Object.assign(leap, {phase: 'idle', time: 0, prey: null});
}

/** One step; null when there is no leap going on */
export function updateLeap(
	leap: Leap, game: Infection, world: InfectionWorld, seconds: number, random: () => number = Math.random
): LeapStep | null {
	leap.rest = Math.max(0, leap.rest - seconds);
	const {prey, from, to} = leap;

	if (leap.phase === 'idle') {
		return null;
	}

	if (!game.humans.includes(prey)) {
		stopLeap(leap);

		return null;
	}

	leap.time += seconds;

	if (leap.phase === 'leap') {
		const share = Math.min(1, leap.time / AirSeconds);
		const at = {x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share};

		if (share < 1) {
			return {at};
		}

		Object.assign(leap, {phase: 'pin', time: 0});
		// they go down on the back now, head away (#821)
		prey.upright = !layDown(prey, 'lying', world);
		scream(game, prey, world.scale);

		return {at, isLanding: true};
	}

	if (leap.time < Tuning.game.leapPin) {
		return {at: to};
	}

	delete prey.held;
	const turned = turnOver(game, prey, world, random);
	Object.assign(leap, {phase: 'idle', time: 0, prey: null, rest: Tuning.game.leapRest});

	return {at: to, turned};
}
