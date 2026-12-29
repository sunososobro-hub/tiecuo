// Somebody new who only follows the arrow and presses when told (#918): bitten within half a minute wherever one begins
import Near from "./near";
import {bite, createInfection, createTurned, Hunter, Infection, InfectionWorld, isInBite, Rules, updateInfection} from "../../../lib/game/infection";
import {coachStep, createLure, endLure, Lure, stepLure} from "../../../lib/game/firstBite";
import {countDead, countLive, createIsland, IslandState, People, restoreIsland} from "../../../lib/game/island";

type Point = {x: number; z: number};
type Box = [number, number, number, number];

const Step = 0.05;
const Run = 6.5 * Rules.playerShare;

/** mulberry32 */
const createRandom = (seed: number): () => number => () => {
	seed = seed + 0x6D2B79F5 | 0;
	let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
	t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;

	return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

/** Houses in blocks with streets and alleys between them, a few walls in the streets, and the sea on one side */
function createTown(random: () => number, scale: number): InfectionWorld {
	const boxes: Box[] = [];

	for (let i = -6; i <= 6; i++) {
		for (let j = -6; j <= 6; j++) {
			const [x, z] = [i * 16 + random() * 4, j * 14 + random() * 4];

			if (random() < 0.75) {
				boxes.push([x, z, x + 7 + random() * 6, z + 6 + random() * 5]);
			}

			if (random() < 0.4) {
				boxes.push(random() < 0.5 ? [x - 2, z - 2, x + 3, z - 1.8] : [x - 2, z - 2, x - 1.8, z + 3]);
			}
		}
	}

	const inside = (x: number, z: number, room: number): Box => (
		boxes.find(([x0, z0, x1, z1]) => x > x0 - room && x < x1 + room && z > z0 - room && z < z1 + room)
	);

	return {
		scale,
		allows: (x, z) => x / scale < 60 && !inside(x / scale, z / scale, 0),
		push: (from, x, z, radius): Point => {
			const count = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z) / scale / 0.1));
			let at = {x: from.x / scale, z: from.z / scale};

			for (let i = 0; i < count; i++) {
				let next = {x: at.x + (x - from.x) / scale / count, z: at.z + (z - from.z) / scale / count};

				for (let k = 0; k < 3; k++) {
					const box = inside(next.x, next.z, radius / scale - 1e-6);

					if (!box) {
						break;
					}

					const r = radius / scale;
					const outs = [[box[0] - r, next.z], [box[2] + r, next.z], [next.x, box[1] - r], [next.x, box[3] + r]];
					const [ox, oz] = outs.sort((a, b) => Math.hypot(a[0] - next.x, a[1] - next.z) - Math.hypot(b[0] - next.x, b[1] - next.z))[0];
					next = {x: ox, z: oz};
				}

				at = next;
			}

			return {x: at.x * scale, z: at.z * scale};
		},
		canSee: (from, to): boolean => {
			const [ax, az, dx, dz] = [from.x, from.z, to.x - from.x, to.z - from.z].map(n => n / scale);

			return !boxes.some(([x0, z0, x1, z1]) => {
				const [a, b] = [(x0 - ax) / (dx || 1e-9), (x1 - ax) / (dx || 1e-9)];
				const [c, d] = [(z0 - az) / (dz || 1e-9), (z1 - az) / (dz || 1e-9)];

				return Math.max(0, Math.min(a, b), Math.min(c, d)) <= Math.min(1, Math.max(a, b), Math.max(c, d));
			});
		}
	};
}

interface Play {
	game: Infection;
	island: IslandState;
	near: Near;
	lure: Lure;
	me: Hunter;
	world: InfectionWorld;
	random: () => number;
}

const cellAt = (): number => 0;

function begin(seed: number, scale: number, companions: number): Play {
	const random = createRandom(seed);
	const world = createTown(random, scale);
	const island = createIsland();
	let at: Point;

	do {
		at = {x: (random() - 0.5) * 90 * scale, z: (random() - 0.5) * 90 * scale};
	} while (!world.allows(at.x, at.z) || Math.hypot(world.push(at, at.x, at.z, 0.3 * scale).x - at.x, world.push(at, at.x, at.z, 0.3 * scale).z - at.z) > 0.01 * scale);

	const game = createInfection(at);

	for (let i = 0; i < companions; i++) {
		game.turned.push(createTurned({x: at.x + (i + 1) * scale, z: at.z + scale}, i, 0, 0, random));
	}

	return {
		game, island, random, world, near: new Near(game, island, 6, random, cellAt), lure: createLure(true, true),
		me: {...at, yaw: random() * Math.PI * 2, speed: 0}
	};
}

/** @param isIdle looks on and does nothing. Seconds to the bite, or null */
function play({game, near, lure, me, world, random}: Play, seconds: number, isIdle: boolean = false): number | null {
	const {scale} = world;

	for (let t = 0; t < seconds; t += Step) {
		const isInView = (at: Point): boolean => {
			const turn = Math.atan2(at.z - me.z, at.x - me.x) - me.yaw;

			return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.75 && world.canSee(me, at);
		};
		stepLure(lure, game, near, me, world, 6, isInView, Step, random);
		near.update(me, world, Step);
		const target = lure.easy;

		if (target && !isIdle) {
			const turn = Math.atan2(target.z - me.z, target.x - me.x) - me.yaw;
			const left = Math.atan2(Math.sin(turn), Math.cos(turn));
			me.yaw += Math.sign(left) * Math.min(Math.abs(left), 3 * Step);
			const far = Math.hypot(target.x - me.x, target.z - me.z);

			if (coachStep(far / scale, isInBite(game, me, target, world)) === 'bite' && bite(game, me, world, random)) {
				endLure(lure, game);

				return t;
			}

			const to = world.push(me, me.x + Math.cos(me.yaw) * Run * scale * Step, me.z + Math.sin(me.yaw) * Run * scale * Step, 0.3 * scale);
			const isDry = world.allows(to.x, to.z);
			me.speed = isDry ? Math.hypot(to.x - me.x, to.z - me.z) / scale / Step : 0;

			if (isDry) {
				Object.assign(me, to);
			}
		}

		game.centre = {x: me.x, z: me.z};
		const bitten = updateInfection(game, me, world, Step, random);
		expect(bitten).toHaveLength(0);
	}

	return null;
}

const everybody = ({game, island}: Play): number => countLive(island) + countDead(island) + game.humans.length + game.turned.length;

/** The first ones, and those that begin in a nook with no long way out */
const Seeds = [...Array.from({length: 30}, (_, i) => i + 1), 60, 89, 212, 234, 256, 266, 305];

test.each([['alone', 0, 1], ['with others of the dead about', 4, 1], ['on the scale of the map', 2, 1.1]])('a new game %s', (_, companions, scale) => {
	const times = Seeds.map(seed => {
		const one = begin(seed, scale, companions);
		const time = play(one, 30);
		expect(everybody(one)).toBe(People + companions);

		return time;
	});

	expect(times.filter(time => time === null)).toHaveLength(0);
});

test('left without a bite and taken up again: somebody is there again', () => {
	for (const seed of Seeds) {
		const first = begin(seed, 1, 0);
		expect(play(first, 6, true)).toBeNull();
		const kept = first.near.count();
		expect(countLive(kept)).toBe(People);

		const game = createInfection(first.me);
		const island = restoreIsland({version: 1, ...kept, time: 6, mine: 0, lat: 0, lon: 0});
		const again: Play = {...first, game, island, near: new Near(game, island, 6, first.random, cellAt), lure: createLure(true, true)};
		expect(play(again, 30)).not.toBeNull();
		expect(everybody(again)).toBe(People);
	}
});

test('one who comes to nothing is made good, and the count stays right', () => {
	for (const seed of Seeds.slice(0, 12)) {
		const one = begin(seed, 1, 0);
		play(one, 1, true);
		const {easy} = one.lure;
		expect(easy).not.toBeNull();
		// looked on for longer than `patience`
		play(one, 25, true);
		expect(one.lure.easy).not.toBe(easy);
		// no look that has to be loaded first
		expect(one.lure.easy.look).toBe(easy.look);
		expect(one.game.humans.filter(human => human.easy && !one.lure.leaving.includes(human))).toEqual([one.lure.easy]);
		expect(everybody(one)).toBe(People);
		expect(play(one, 30)).not.toBeNull();
		expect(one.game.humans.some(human => human.easy)).toBe(false);
	}
});

test('who has bitten before gets the one of a new game and no other', () => {
	const one = begin(3, 1, 0);
	one.lure = createLure(false, true);
	play(one, 1, true);
	const {easy} = one.lure;
	expect([one.game.first, easy?.easy]).toEqual([false, true]);
	one.near.takeBack(easy);
	play(one, 30, true);
	expect(one.lure.easy).toBe(easy);
});
