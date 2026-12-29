// One game without pictures, see `wallWalk.test.ts`
import {bite, createInfection, findNearest, Hunter, InfectionWorld, updateInfection} from "~/lib/game/infection";
import {createIsland} from "~/lib/game/island";
import Near from "../near";
import createWorld from "./world";
import type {Place} from "./loadPlace";

export interface Counts {
	/** Steps of the living and the dead whose way went through a wall */
	through: number;
	/** The same of the player */
	mine: number;
	/** Times somebody came to stand under a roof */
	inside: number;
	/** Times somebody came into deep water */
	water: number;
	/** Times somebody who wanted to walk got nowhere for five seconds */
	stuck: number;
}

/** Seconds of a game */
const Length = 90;
/** Heights above the ground at which a wall between two places of the middle counts, metres */
const Heights = [0.6, 1.2];
const StuckAfter = 5;
/** As `MaxWalkStep` and `BodyRadius` in FreeControlsNavigator, map units */
const PlayerPiece = 0.25;
const PlayerRadius = 0.4;

const createRandom = (seed: number): (() => number) => (): number => {
	seed = (seed + 0x6D2B79F5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

interface Body {
	x: number;
	z: number;
	walking?: boolean;
	rising?: number;
	held?: string;
}

interface Track {
	x: number;
	z: number;
	inside: boolean;
	water: boolean;
	/** Where it was when it last got on, and how long ago */
	fromX: number;
	fromZ: number;
	still: number;
}

export default function playGame(place: Place, seed: number, Step: number): Counts {
	const {collision, tile} = place.create();
	const {scale} = place;
	const random = createRandom(seed);
	const world: InfectionWorld = createWorld(collision, () => 0, scale);
	const me: Hunter = {x: place.centre.x, z: place.centre.z, yaw: 0, speed: 0};

	// onto free ground near the middle
	for (let i = 0; i < 2000 && !world.allows(me.x, me.z); i++) {
		me.x = place.centre.x + (random() - 0.5) * 100 * scale;
		me.z = place.centre.z + (random() - 0.5) * 100 * scale;
	}

	const game = createInfection(me);
	const island = createIsland();
	const near = new Near(game, island, 4, random, () => island.live.findIndex(n => n > 100));
	const tracks: Map<Body, Track> = new Map();
	const counts: Counts = {through: 0, mine: 0, inside: 0, water: 0, stuck: 0};

	// as after some seconds in the game: the houses are open before anybody is put among them
	collision.openNear(me.x, me.z, () => 0);

	const look = (one: Body, isWalking: boolean): void => {
		const inside = collision.isIndoors(one.x, one.z, 0);
		const water = collision.isDeep(one.x, one.z);
		let track = tracks.get(one);

		if (!track) {
			track = {x: one.x, z: one.z, inside: false, water: false, fromX: one.x, fromZ: one.z, still: 0};
			tracks.set(one, track);
		} else if (Math.hypot(one.x - track.x, one.z - track.z) > 1e-6 && Heights.some(height => !collision.isClear(
			{x: track.x, y: height * scale, z: track.z}, {x: one.x, y: height * scale, z: one.z}
		))) {
			counts[one === me ? 'mine' : 'through']++;
		}

		counts.inside += inside && !track.inside ? 1 : 0;
		counts.water += water && !track.water ? 1 : 0;
		Object.assign(track, {x: one.x, z: one.z, inside, water});

		if (!isWalking || Math.hypot(one.x - track.fromX, one.z - track.fromZ) > 0.5 * scale) {
			Object.assign(track, {fromX: one.x, fromZ: one.z, still: 0});
		} else {
			track.still += Step;

			if (track.still >= StuckAfter) {
				counts.stuck++;
				track.still = 0;
			}
		}
	};

	let aside = 0;

	for (let time = 0, opened = 0; time < Length; time += Step) {
		game.centre = {x: me.x, z: me.z};

		if (time >= opened) {
			collision.openNear(me.x, me.z, () => 0);
			opened = time + 1;
		}

		near.update(me, world, Step);

		// the player runs after the nearest one, and turns aside at whatever is in the way
		const prey = findNearest(game, me);
		const from = {x: me.x, z: me.z};

		if (prey) {
			aside = random() < Step / 2 ? (random() - 0.5) * 3 : aside * (1 - Step);
			me.yaw = Math.atan2(prey.z - me.z, prey.x - me.x) + aside;
			const reach = 3.9 * scale * Step;
			const pieces = Math.max(1, Math.ceil(reach / PlayerPiece));

			for (let i = 0; i < pieces; i++) {
				Object.assign(me, collision.pushOnFoot(me, me.x + Math.cos(me.yaw) * reach / pieces, me.z + Math.sin(me.yaw) * reach / pieces, 0, PlayerRadius));
			}
		}

		me.speed = Math.hypot(me.x - from.x, me.z - from.z) / scale / Step;
		look(me, false);

		// a bite now and then, not all at once
		if (time % 4 < Step) {
			bite(game, me, world, random);
		}

		updateInfection(game, me, world, Step, random);
		game.humans.forEach(one => look(one, one.walking && !one.held));
		game.turned.forEach(one => look(one, one.walking && one.rising === 0));
	}

	return counts;
}
