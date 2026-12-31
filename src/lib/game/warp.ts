// Jumping to where the chase is (#849), for the one who plays the dead: beside one of the others who is after somebody, or
// a good way off somebody alive when nobody is chasing. One still has to run them down. Pure numbers: no drawing
// 自己寫 warp：partmoor 沒有「跳到追逐處」的零件；挑格子和落點都靠這個模式的全島人數
import type {Lane} from "./traffic";
import {Tuning} from "./tuning";

export interface Point {
	x: number;
	z: number;
}

/** 估, metres */
export const WarpRules = {
	/** A chase this near is one already being at: no jump to it */
	here: 90,
	/** Where the quarry is put, ahead of where the player lands */
	prey: 32,
	/** And the one after it, on the same line */
	chaser: 20,
	/** Living ones farther off than this are worth a jump when nobody is chasing */
	worth: 250,
	/** Round a place to stand, so much has to be free */
	room: 0.6
};

export interface WarpWorld {
	scale: number;
	/** Ground one can stand on: loaded, not deep water, not under a roof */
	allows(x: number, z: number): boolean;
	/** Out of the walls. As `InfectionWorld.push` */
	push(from: Point, x: number, z: number, radius: number): Point;
	/** No wall between the two */
	canSee(from: Point, to: Point): boolean;
}

export interface WarpTarget {
	cell: number;
	/** The quarry, or the middle of its cell */
	at: Point;
	/** One of the dead is after it */
	isChase: boolean;
}

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Where to. `chase`: a chase going on in person, if any. `count`: the whole island, cell by cell; a cell with both the
 * dead and the living is one where they are after them. The nearest such place that one is not at already
 */
export function pickTarget(
	me: Point, chase: {cell: number; at: Point} | null, count: {live: number[]; dead: number[]}, centre: (cell: number) => Point, scale: number
): WarpTarget | null {
	if (chase && apart(me, chase.at) > WarpRules.prey * scale * 1.5) {
		return {...chase, isChase: true};
	}

	const nearest = (isWanted: (cell: number) => boolean, least: number): {cell: number; at: Point} | null => {
		let best: {cell: number; at: Point} = null;

		count.live.forEach((n, cell) => {
			if (n === 0 || !isWanted(cell)) {
				return;
			}

			const at = centre(cell);

			if (apart(me, at) > least * scale && (!best || apart(me, at) < apart(me, best.at))) {
				best = {cell, at};
			}
		});

		return best;
	};

	const hunted = nearest(cell => count.dead[cell] > 0, WarpRules.here);

	if (hunted) {
		return {...hunted, isChase: true};
	}

	const living = nearest(() => true, WarpRules.worth) ?? nearest(() => true, -1);

	return living && {...living, isChase: false};
}

/** Out of the water, the houses and the walls, and not shut in: from here one gets a few steps in some direction */
export function isStandable(at: Point, world: WarpWorld): boolean {
	const {scale} = world;

	if (!world.allows(at.x, at.z)) {
		return false;
	}

	const free = world.push(at, at.x, at.z, WarpRules.room * scale);

	if (apart(free, at) > 0.05 * scale) {
		return false;
	}

	let open = 0;

	for (let i = 0; i < 8; i++) {
		const to = {x: at.x + Math.sin(i * Math.PI / 4) * 5 * scale, z: at.z + Math.cos(i * Math.PI / 4) * 5 * scale};

		if (world.allows(to.x, to.z) && world.canSee(at, to)) {
			open++;
		}
	}

	return open >= 2;
}

/** Points along the roads around, every few metres */
export function roadPoints(lanes: readonly Lane[], scale: number, every: number = 8): Point[] {
	const found: Point[] = [];

	for (const {road: {points, isBridge}} of lanes) {
		// nobody is set down below a bridge, in the river
		for (let i = isBridge ? points.length : 1; i < points.length; i++) {
			const [ax, az] = points[i - 1];
			const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
			const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (every * scale)));

			for (let k = 0; k < count; k++) {
				found.push({x: ax + dx * k / count, z: az + dz * k / count});
			}
		}
	}

	return found;
}

export interface Chase {
	land: Point;
	chaser: Point;
	prey: Point;
}

/** A straight open line near `from`: the player at one end, the quarry at the other, one of the dead between them */
export function stageChase(from: Point, roads: Point[], world: WarpWorld): Chase | null {
	const {scale} = world;
	const starts = [...roads.filter(p => apart(p, from) < 60 * scale).sort((a, b) => apart(a, from) - apart(b, from)).slice(0, 24), from];

	for (let k = 0; k < 8; k++) {
		starts.push({x: from.x + Math.sin(k * Math.PI / 4) * 12 * scale, z: from.z + Math.cos(k * Math.PI / 4) * 12 * scale});
	}

	for (const land of starts) {
		if (!isStandable(land, world)) {
			continue;
		}

		for (let i = 0; i < 24; i++) {
			const angle = i / 24 * Math.PI * 2;
			const along = (metres: number): Point => ({x: land.x + Math.sin(angle) * metres * scale, z: land.z + Math.cos(angle) * metres * scale});
			const far = Math.max(WarpRules.prey, Tuning.game.jumpClosest + 2);
			const [chaser, prey] = [along(far - WarpRules.prey + WarpRules.chaser), along(far)];

			if (isStandable(prey, world) && isStandable(chaser, world) && world.canSee(land, prey)) {
				return {land, chaser, prey};
			}
		}
	}

	return null;
}

/** With nobody chasing: on a road, `jumpNear` to `jumpFar` metres from the quarry, the nearest such place to `from` */
export function landFar(from: Point, prey: Point, roads: Point[], world: WarpWorld): Point | null {
	const {jumpNear, jumpFar} = Tuning.game;
	const fits = (p: Point): boolean => apart(p, prey) >= jumpNear * world.scale && apart(p, prey) <= jumpFar * world.scale;
	const ring: Point[] = [];

	for (let k = 0; k < 16; k++) {
		const far = (jumpNear + jumpFar) / 2 * world.scale;
		ring.push({x: prey.x + Math.sin(k * Math.PI / 8) * far, z: prey.z + Math.cos(k * Math.PI / 8) * far});
	}

	const byNear = (all: Point[]): Point[] => all.filter(fits).sort((a, b) => apart(a, from) - apart(b, from));

	return byNear(roads).find(p => isStandable(p, world)) ?? byNear(ring).find(p => isStandable(p, world)) ?? null;
}

/** Where to be set down first, before the ground there is known: `metres` from the target on the player's side */
export function towards(me: Point, target: Point, metres: number, scale: number): Point {
	const far = apart(me, target) || 1;

	return {x: target.x + (me.x - target.x) / far * metres * scale, z: target.z + (me.z - target.z) / far * metres * scale};
}

/** The wait between two jumps */
export class Rest {
	public left: number = 0;

	public start(): void {
		this.left = Tuning.game.jumpRest;
	}

	public pass(seconds: number): void {
		this.left = Math.max(0, this.left - seconds);
	}

	/** The player's teeth found somebody: at once again */
	public clear(): void {
		this.left = 0;
	}
}
