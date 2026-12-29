import {
	alarm, bite, createInfection, findNearest, formatSeconds, Hunter, Infection, InfectionWorld, knockDown, populate, Rules, settle, updateInfection
} from "./infection";

const createRandom = (seed: number) => (): number => {
	seed = seed + 0x6D2B79F5 | 0;
	let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
	t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;

	return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
};

interface Block {x: number; z: number; w: number; d: number}

/** A village by the water (z < -45): boxes are houses */
const Houses: Block[] = [
	{x: 12, z: 10, w: 10, d: 8}, {x: -14, z: 12, w: 12, d: 8}, {x: 30, z: -8, w: 8, d: 14}, {x: -30, z: -10, w: 10, d: 10},
	{x: 0, z: 34, w: 16, d: 8}, {x: -34, z: 30, w: 8, d: 12}, {x: 34, z: 32, w: 10, d: 10}
];
const isIn = ({x, z, w, d}: Block, px: number, pz: number, edge: number = 0): boolean =>
	Math.abs(px - x) < w / 2 + edge && Math.abs(pz - z) < d / 2 + edge;

const createWorld = (houses: Block[] = Houses, scale: number = 1): InfectionWorld => {
	const hits = (x: number, z: number, edge: number = 0): boolean => houses.some(house => isIn(house, x / scale, z / scale, edge));

	return {
		scale,
		allows: (x, z) => z / scale > -45 && !hits(x, z),
		push: (from, x, z, radius): {x: number; z: number} => {
			const blocked = (px: number, pz: number): boolean => pz / scale <= -45 || hits(px, pz, radius / scale);

			return !blocked(x, z) ? {x, z} : !blocked(x, from.z) ? {x, z: from.z} : !blocked(from.x, z) ? {x: from.x, z} : {x: from.x, z: from.z};
		},
		canSee: (a, b): boolean => {
			const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / scale * 2);

			for (let i = 1; i < steps; i++) {
				if (hits(a.x + (b.x - a.x) * i / steps, a.z + (b.z - a.z) * i / steps)) {
					return false;
				}
			}

			return true;
		}
	};
};

const start = (world: InfectionWorld, random: () => number): Infection => {
	const game = createInfection({x: 0, z: 0});

	for (let i = 0; i < 50 && populate(game, world, 6, random) > 0; i++);

	return game;
};

const human = (game: Infection, x: number, z: number, heading: number = 0): void => {
	game.humans.push({
		x, z, heading, look: 2, walking: false, phase: 0, mood: 'calm', startle: 0, think: 0, safe: 0, ran: 0, goal: null, mind: 1e9, pace: 1
	});
	game.total++;
};

const still = (x: number, z: number, yaw: number = 0, speed: number = 0): Hunter => ({x, z, yaw, speed});

test('it begins with the player as the only one of the dead', () => {
	const world = createWorld();
	const game = start(world, createRandom(1));

	expect(game.turned).toHaveLength(0);
	expect(game.humans).toHaveLength(Rules.humans);
	expect(game.total).toBe(Rules.humans);

	for (const one of game.humans) {
		expect(world.allows(one.x, one.z)).toBe(true);
		expect(Math.hypot(one.x, one.z)).toBeGreaterThanOrEqual(Rules.spawnNear - 0.01);
	}
});

test('the living dash faster than the dead, and then slower than the player', () => {
	expect(6.5 * Rules.playerShare).toBeLessThan(Rules.flee);
	expect(Rules.turnedHunt).toBeLessThan(Rules.flee);
	expect(Rules.tired).toBeLessThan(6.5 * Rules.playerShare);
});

test('alone, in a straight line, the player runs one down', () => {
	const world = createWorld([]);
	const game = createInfection({x: 0, z: 0});
	human(game, 0, 14, Math.PI);
	const me = still(0, 0, Math.PI / 2, 3.9);

	while (game.time < 40 && !bite(game, me, world)) {
		me.yaw = Math.atan2(game.humans[0].z - me.z, game.humans[0].x - me.x);
		me.x += Math.cos(me.yaw) * 3.9 / 20;
		me.z += Math.sin(me.yaw) * 3.9 / 20;
		// they run straight on
		game.centre = {x: me.x, z: me.z};
		updateInfection(game, me, world, 1 / 20, () => 0.5);
	}

	expect(game.humans).toHaveLength(0);
	expect(game.time).toBeLessThan(30);
});

test('out in the open they stop on their feet, never down', () => {
	const world = createWorld([]);
	const game = createInfection({x: 0, z: 0});
	human(game, 0, 8, Math.PI);
	const moods = new Set<string>();

	for (let i = 0; i < 900; i++) {
		// seen once, then the dead one is far away
		updateInfection(game, still(0, i < 20 ? 0 : -500), world, 1 / 30, () => 0.5);
		moods.add(game.humans[0].mood);
	}

	expect(moods).toContain('rest');
	expect(moods).not.toContain('hide');
});

test('one who sees the player runs away, one with the back turned does not notice a quiet one', () => {
	const world = createWorld([]);
	const seen = createInfection({x: 0, z: 0});
	human(seen, 0, 10, Math.PI);
	const behind = createInfection({x: 0, z: 0});
	human(behind, 0, 10, 0);

	for (let i = 0; i < 40; i++) {
		updateInfection(seen, still(0, 0), world, 0.05, () => 0.5);
		updateInfection(behind, still(0, 0, 0, 1), world, 0.05, () => 0.5);
	}

	expect(seen.humans[0].mood).toBe('flee');
	expect(seen.humans[0].z).toBeGreaterThan(13);
	expect(behind.humans[0].mood).toBe('calm');
});

test('a wall hides the player from them', () => {
	const world = createWorld([{x: 0, z: 5, w: 10, d: 2}]);
	const game = createInfection({x: 0, z: 0});
	human(game, 0, 10, Math.PI);
	updateInfection(game, still(0, 0), world, 0.05, () => 0.5);

	expect(game.humans[0].mood).toBe('calm');
});

test('they get down only by a wall that is between them and the dead', () => {
	const world = createWorld();
	const me = still(0, 0);
	let hidden = 0;

	for (let seed = 1; seed <= 30; seed++) {
		const random = createRandom(seed);
		const game = createInfection({x: 0, z: 0});
		human(game, 0, 8, Math.PI);
		const [one] = game.humans;

		for (let i = 0; i < 900 && one.mood !== 'hide'; i++) {
			updateInfection(game, me, world, 1 / 30, random);
		}

		if (one.mood === 'hide') {
			hidden++;
			expect(world.canSee(one, me)).toBe(false);
			expect([0, 1, 2, 3, 4, 5, 6, 7].some(i => !world.canSee(one, {
				x: one.x + Math.sin(i * Math.PI / 4) * Rules.coverNear, z: one.z + Math.cos(i * Math.PI / 4) * Rules.coverNear
			}))).toBe(true);
		}
	}

	expect(hidden).toBeGreaterThan(0);
});

test('the bitten one lies down, gets up as one of the dead and bites the next', () => {
	const world = createWorld([]);
	const game = createInfection({x: 0, z: 0});
	human(game, 0, 1.5);
	const turned = bite(game, still(0, 0, Math.PI / 2), world, () => 0.5);

	expect(turned?.look).toBe(2);
	expect(game.humans).toHaveLength(0);
	expect(settle(game)).toBe(false);
	human(game, 0, 2.2);
	const bitten = updateInfection(game, still(-30, 0), world, 0.05, () => 0.5);
	expect(bitten).toHaveLength(0);

	// boxed in: the second cannot get away
	const boxed = {...world, allows: (): boolean => false, push: (from: {x: number; z: number}): {x: number; z: number} => from};
	let all = 0;

	for (let i = 0; i < 200; i++) {
		all += updateInfection(game, still(-30, 0), boxed, 0.05, () => 0.5).length;
	}

	expect(all).toBe(1);
	expect(game.turned).toHaveLength(2);
	expect(settle(game)).toBe(true);
});

test('a bite needs to be near, in front and rested', () => {
	const world = createWorld([]);
	const game = createInfection({x: 0, z: 0});
	human(game, 0, 1.6);

	expect(bite(game, still(0, -3, Math.PI / 2), world)).toBeNull();
	expect(bite(game, still(0, 0, Math.PI / 2), world)).toBeNull();
	game.wait = 0;
	expect(bite(game, still(0, 0, -Math.PI / 2), world)).toBeNull();
	game.wait = 0;
	expect(bite(game, still(0, 0, Math.PI / 2), world)).not.toBeNull();
});

/** A plain player: straight at the nearest one, along the walls, biting whenever it can */
function playOut(seed: number, scale: number = 1): {seconds: number; left: number; firstBite: number} {
	const world = createWorld(Houses, scale);
	const random = createRandom(seed);
	const game = createInfection({x: 0, z: 0});

	for (let i = 0; i < 50 && populate(game, world, 6, random) > 0; i++);

	const me = still(0, 0);
	const seconds = 1 / 20;
	let firstBite = 0;
	let detour = 0;
	let side = 1;

	while (!settle(game) && game.time < 1200) {
		const target = findNearest(game, me);

		if (target) {
			detour -= seconds;
			me.yaw = Math.atan2(target.z - me.z, target.x - me.x) + (detour > 0 ? side * 1.4 : 0);
			const reach = 6.5 * Rules.playerShare * scale * seconds;
			const to = world.push(me, me.x + Math.cos(me.yaw) * reach, me.z + Math.sin(me.yaw) * reach, 0.3 * scale);

			if (Math.hypot(to.x - me.x, to.z - me.z) < reach * 0.4 && detour <= 0) {
				detour = 1.5;
				side = random() < 0.5 ? -1 : 1;
			}

			Object.assign(me, to, {speed: 3.9});

			if (Math.hypot(target.x - me.x, target.z - me.z) < Rules.bite * scale && bite(game, me, world, random)) {
				firstBite = firstBite || game.time;
			}
		}

		updateInfection(game, me, world, seconds, random);
	}

	return {seconds: game.time, left: game.humans.length, firstBite};
}

test('a whole game can be won, neither at once nor never', () => {
	const games = Array.from({length: 12}, (_, i) => playOut(i + 1));

	if (process.env.SHOW) {
		console.log(games);
	}

	for (const {left, seconds} of games) {
		expect(left).toBe(0);
		expect(seconds).toBeGreaterThan(45);
		expect(seconds).toBeLessThan(300);
	}

	const middle = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1];
	expect(middle(games.map(game => game.firstBite))).toBeLessThan(30);
});

test('the size of a metre on the map changes nothing', () => {
	const {left} = playOut(3, 1.08);

	expect(left).toBe(0);
});

test('breaking glass sends those near away from it, and a companion goes up after the player', () => {
	const world = createWorld([]);
	const game = createInfection({x: 0, z: 0});
	human(game, 3, 0);
	human(game, 40, 0);
	human(game, 0, 3);
	game.humans[2].held = 'hidden';
	alarm(game, {x: 0, z: 0}, 1);
	expect(game.humans.map(one => one.mood === 'flee')).toEqual([true, false, false]);
	expect(game.humans[0].way).toBeCloseTo(Math.PI / 2);

	const one = bite(game, still(3, 0), world);
	Object.assign(one, {rising: 0, trail: {points: [{x: 3, z: 0, feet: 0}, {x: 3, z: 0, feet: 6}], next: 0}});

	for (let i = 0; i < 60; i++) {
		updateInfection(game, null, world, 0.05);
	}

	expect(one.y).toBeCloseTo(6);
});

test('time is written like on a watch', () => {
	expect(formatSeconds(0)).toBe('0:00');
	expect(formatSeconds(65.9)).toBe('1:05');
});

describe('a vehicle among the living (#813)', () => {
	const open = createWorld([]);
	// driving along +z
	const vehicle = {x: 0, z: 0, heading: 0};
	const run = (game: Infection, me: Hunter | null, seconds: number, random: () => number): void => {
		for (let t = 0; t < seconds; t += 0.05) {
			updateInfection(game, me, open, 0.05, random);
		}
	};

	test('knocks down, never infects, and one is up and running after a moment', () => {
		const random = createRandom(1);
		const game = createInfection({x: 0, z: 0});
		human(game, 0.3, 2);
		const [one] = game.humans;

		expect(knockDown(game, one, vehicle, 0.9, open)).toBe(true);
		expect(knockDown(game, one, vehicle, 0.9, open)).toBe(false);
		run(game, null, 1, random);
		// clear of the side of the car
		expect(one.x).toBeGreaterThan(0.9 + Rules.knockClear - 0.05);
		expect(one.down).toBeDefined();
		run(game, null, Rules.knockedFor, random);
		expect(one.down).toBeUndefined();
		expect(one.mood).toBe('flee');
		expect(game.humans.length).toBe(1);
		expect(game.turned.length).toBe(0);
	});

	test('goes to the other side when there is a wall', () => {
		const walled = createWorld([{x: 4, z: 2, w: 6, d: 4}]);
		const game = createInfection({x: 0, z: 0});
		human(game, 0.5, 2);
		knockDown(game, game.humans[0], vehicle, 0.9, walled);

		expect(game.humans[0].down.to.x).toBeLessThan(-0.9);
	});

	test('the car is heard before the scooter, and the scooter before steps', () => {
		const heard = (far: number, engine: number): boolean => {
			const random = createRandom(2);
			const game = createInfection({x: 0, z: 0});
			// back turned: nothing is seen
			human(game, 0, far, 0);
			run(game, {x: 0, z: 0, yaw: 0, speed: 8, engine}, 0.1, random);

			return game.humans[0].mood === 'flee';
		};

		expect(heard(25, Rules.carHeard)).toBe(true);
		expect(heard(25, Rules.scooterHeard)).toBe(false);
		expect(heard(12, Rules.scooterHeard)).toBe(true);
		expect(heard(12, 0)).toBe(false);
	});
});
