// The long tongue of the first of the dead (#788): out, stuck, and the one it holds is dragged in and bitten.
// Pure numbers: no drawing, no sound. Map units; `feet` is a height in map units, `scale` is map units per metre.
// How far and how often: `tuning.tongue` of config.json. Every other number is 估.
// 自己寫 tongue：partmoor 沒有舌頭、繩索拉人的零件；要接這個模式的咬和牆
import {Human, Infection, InfectionWorld, Turned, turnOver} from "./infection";
import type {Spot} from "./climb";
import {Tuning} from "./tuning";

export interface Tongued extends Spot {
	/** 0 looks towards +x */
	yaw: number;
}

/** A window that has been broken: its two sides and the hole, `feet` of the hole at its sill */
export interface Hole {
	a: Spot;
	hole: Spot;
	b: Spot;
}

export interface TongueWorld {
	scale: number;
	ground(x: number, z: number): number | null;
	/** No wall on the straight line, `feet` being the height of the line itself */
	isClear(from: Spot, to: Spot): boolean;
	/** Under the same roof with a floor in between */
	isFloorBetween(from: Spot, to: {x: number; z: number}): boolean;
	holes: readonly Hole[];
	/** The ground the bitten one gets up on */
	street: InfectionWorld;
}

export interface Tongue {
	phase: 'idle' | 'out' | 'stick' | 'back';
	/** Seconds in this phase */
	time: number;
	/** Seconds until it can be shot again */
	rest: number;
	human: Human | null;
	/** Points it bends through: a broken window */
	via: Spot[];
	/** Where the one it holds stood */
	from: Spot | null;
	/** Where its end is */
	tip: Spot | null;
}

export type TongueEvent = {kind: 'stick' | 'pull'} | {kind: 'bitten'; turned: Turned};

export const TongueRules = {
	mouth: 1.5,
	chest: 1.2,
	out: 0.18,
	stick: 0.3,
	/** Metres a second of the drag */
	pull: 9,
	retract: 0.15,
	/** So near in front of the player the drag ends */
	arrive: 0.9,
	/** From a roof one leans this far over the edge */
	lean: 1.3,
	/** A tongue through a window bends no more than this, radians */
	bend: 0.8
};

export const createTongue = (): Tongue => ({phase: 'idle', time: 0, rest: 0, human: null, via: [], from: null, tip: null});

const flat = (a: {x: number; z: number}, b: {x: number; z: number}): number => Math.hypot(a.x - b.x, a.z - b.z);
const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.feet - b.feet, a.z - b.z);
const angle = (a: number): number => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));

export const getMouth = (me: Tongued, scale: number): Spot => ({x: me.x, z: me.z, feet: me.feet + TongueRules.mouth * scale});

const getChest = (human: Human, world: TongueWorld): Spot => (
	{x: human.x, z: human.z, feet: (human.y ?? human.stands ?? world.ground(human.x, human.z) ?? 0) + TongueRules.chest * world.scale}
);

/** The way to the chest: straight (an empty list), through a broken window, or null when walls are in the way */
function findWay(mouth: Spot, chest: Spot, world: TongueWorld): Spot[] | null {
	const {scale} = world;
	const range = Tuning.tongue.range * scale;

	if (apart(mouth, chest) <= range) {
		if (world.isClear(mouth, chest)) {
			return [];
		}

		// down from a roof: the head goes out over the edge
		const far = flat(mouth, chest);
		const share = Math.min(1, TongueRules.lean * scale / (far || 1));
		const lean: Spot = {x: mouth.x + (chest.x - mouth.x) * share, z: mouth.z + (chest.z - mouth.z) * share, feet: mouth.feet};

		if (mouth.feet - chest.feet > 2 * scale && world.isClear(mouth, lean) && world.isClear(lean, chest)) {
			return [];
		}
	}

	for (const {a, hole, b} of world.holes) {
		const through: Spot = {x: hole.x, z: hole.z, feet: hole.feet + 0.3 * scale};

		if (apart(mouth, through) + apart(through, chest) > range) {
			continue;
		}

		const bend = angle(Math.atan2(chest.z - through.z, chest.x - through.x) - Math.atan2(through.z - mouth.z, through.x - mouth.x));
		const [near, other] = flat(a, mouth) < flat(b, mouth) ? [a, b] : [b, a];
		const at = ({x, z}: Spot): Spot => ({x, z, feet: through.feet});

		// the two sides of the window, and nothing but it between them
		if (bend <= TongueRules.bend && flat(chest, other) < flat(chest, near) &&
			world.isClear(mouth, at(near)) && world.isClear(at(other), chest)) {
			return [through];
		}
	}

	return null;
}

/** The nearest of the living in front that it can reach. None in a hiding place: one has to be seen */
export function findPrey(game: Infection, me: Tongued, world: TongueWorld): {human: Human; via: Spot[]} | null {
	const mouth = getMouth(me, world.scale);
	const range = Tuning.tongue.range * world.scale;
	const ahead = game.humans
		.filter(human => human.held !== 'hidden' && human.held !== 'tongue' && flat(human, me) <= range &&
			angle(Math.atan2(human.z - me.z, human.x - me.x) - me.yaw) <= Tuning.tongue.half)
		.sort((a, b) => flat(a, me) - flat(b, me));

	for (const human of ahead) {
		const via = !world.isFloorBetween(me, human) && findWay(mouth, getChest(human, world), world);

		if (via) {
			return {human, via};
		}
	}

	return null;
}

export const isReady = (tongue: Tongue): boolean => tongue.phase === 'idle' && tongue.rest === 0;

/** Shoots it. The one it goes for, or null when nobody is there or it is not ready */
export function shoot(tongue: Tongue, game: Infection, me: Tongued, world: TongueWorld): Human | null {
	const prey = !game.isOver && isReady(tongue) && findPrey(game, me, world);

	if (!prey) {
		return null;
	}

	const {human, via} = prey;
	const feet = human.stands ?? world.ground(human.x, human.z) ?? me.feet;
	// stands frozen from now on
	Object.assign(human, {held: 'tongue', walking: false, goal: null, refuge: null, heading: Math.atan2(me.x - human.x, me.z - human.z), y: feet});
	Object.assign(tongue, {
		phase: 'out', time: 0, rest: Tuning.tongue.rest, human, via, from: {x: human.x, z: human.z, feet}, tip: getMouth(me, world.scale)
	});

	return human;
}

/** Lets go of whoever it holds, and is gone */
export function letGo(tongue: Tongue): void {
	const {human} = tongue;

	if (human?.held === 'tongue') {
		Object.assign(human, {held: undefined, y: undefined, mood: 'flee', startle: 0.4, safe: 0, think: 0});
	}

	Object.assign(tongue, {phase: 'idle', time: 0, human: null, via: []});
}

/** A share of the way along the points */
function along(points: Spot[], share: number): Spot {
	let left = share * points.slice(1).reduce((sum, point, i) => sum + apart(points[i], point), 0);

	for (let i = 1; i < points.length; i++) {
		const far = apart(points[i - 1], points[i]);

		if (left <= far || i === points.length - 1) {
			const t = far > 0 ? Math.min(1, left / far) : 1;
			const [a, b] = [points[i - 1], points[i]];

			return {x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, feet: a.feet + (b.feet - a.feet) * t};
		}

		left -= far;
	}

	return points[0];
}

/** One step of it, after that of everybody else */
export function updateTongue(
	tongue: Tongue, game: Infection, me: Tongued, world: TongueWorld, seconds: number, random: () => number = Math.random
): TongueEvent | null {
	tongue.rest = Math.max(0, tongue.rest - seconds);

	if (tongue.phase === 'idle') {
		return null;
	}

	const {scale} = world;
	const mouth = getMouth(me, scale);
	const {human} = tongue;
	tongue.time += seconds;

	// bitten by another meanwhile
	if (human && !game.humans.includes(human)) {
		Object.assign(tongue, {phase: 'back', time: 0, human: null});

		return null;
	}

	if (!human) {
		tongue.tip = along([tongue.tip, mouth], Math.min(1, tongue.time / TongueRules.retract));

		if (tongue.time >= TongueRules.retract) {
			letGo(tongue);
		}

		return null;
	}

	const chest = getChest(human, world);

	if (tongue.phase === 'out') {
		tongue.tip = along([mouth, ...tongue.via, chest], Math.min(1, tongue.time / TongueRules.out));

		if (tongue.time >= TongueRules.out) {
			Object.assign(tongue, {phase: 'stick', time: 0});

			return {kind: 'stick'};
		}

		return null;
	}

	tongue.tip = chest;

	if (tongue.phase === 'stick') {
		if (tongue.time >= TongueRules.stick) {
			Object.assign(tongue, {phase: 'back', time: 0});

			return {kind: 'pull'};
		}

		return null;
	}

	const far = TongueRules.arrive * scale;
	const end: Spot = {x: me.x + Math.cos(me.yaw) * far, z: me.z + Math.sin(me.yaw) * far, feet: me.feet};
	const next = tongue.via.length > 0 ? {...tongue.via[0], feet: tongue.via[0].feet - 0.3 * scale} : end;
	const at: Spot = {x: human.x, z: human.z, feet: human.y};
	const left = apart(at, next);
	const step = TongueRules.pull * scale * seconds;
	const to = along([at, next], left > 0 ? Math.min(1, step / left) : 1);
	Object.assign(human, {x: to.x, z: to.z, y: to.feet, walking: false, heading: Math.atan2(me.x - to.x, me.z - to.z)});
	tongue.tip = getChest(human, world);

	if (step < left) {
		return null;
	}

	if (tongue.via.length > 0) {
		tongue.via = tongue.via.slice(1);

		return null;
	}

	// here: the teeth, as any other bite
	const {from} = tongue;
	delete human.y;
	delete human.held;
	delete human.stands;
	const turned = turnOver(game, human, world.street, random);
	game.wait = TongueRules.retract;

	// up on a roof: the new one comes down once it stands, back out over where it stood
	if (me.feet - from.feet > 1.5 * scale) {
		turned.y = me.feet;
		turned.trail = {points: [{x: from.x, z: from.z, feet: me.feet}, from], next: 0};
	}

	Object.assign(tongue, {phase: 'back', time: 0, human: null});

	return {kind: 'bitten', turned};
}
