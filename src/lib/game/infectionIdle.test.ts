// The turned with nobody left round about (#820): a minute without pictures, nobody stands about
import {createHuman, createInfection, createTurned, Hunter, Infection, InfectionWorld, Rules, updateInfection} from "./infection";

const createRandom = (seed: number) => (): number => {
	seed = seed + 0x6D2B79F5 | 0;
	let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
	t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;

	return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
};

/** Open ground with one long wall across */
const world: InfectionWorld = {
	scale: 1,
	allows: (x, z) => !(Math.abs(z - 12) < 1 && Math.abs(x) < 15),
	push: (from, x, z) => (world.allows(x, z) ? {x, z} : {x, z: from.z}),
	canSee: (a, b) => {
		for (let i = 1; i < 40; i++) {
			if (!world.allows(a.x + (b.x - a.x) * i / 40, a.z + (b.z - a.z) * i / 40)) {
				return false;
			}
		}

		return true;
	}
};

/** The share of the turned that stood on one spot for more than 3 s within a minute */
function share(scent: {x: number; z: number} | null, me: Hunter | null, seed: number): number {
	const random = createRandom(seed);
	const game = createInfection({x: 0, z: 0});
	game.total = 6;
	game.scent = scent;

	for (let i = 0; i < 5; i++) {
		game.turned.push(createTurned({x: i * 0.7, z: 3}, 0, 0, 0, random));
	}

	const anchors = game.turned.map(({x, z}) => ({x, z, since: 0, worst: 0}));

	for (let time = 0; time < 60; time += 1 / 30) {
		updateInfection(game, me, world, 1 / 30, random);
		game.turned.forEach((one, i) => {
			const anchor = anchors[i];

			if (Math.hypot(one.x - anchor.x, one.z - anchor.z) > 0.3) {
				Object.assign(anchor, {x: one.x, z: one.z, since: time});
			}

			anchor.worst = Math.max(anchor.worst, time - anchor.since);
		});
	}

	return anchors.filter(anchor => anchor.worst > 3).length / anchors.length;
}

test.each([
	['towards the next of the living', {x: 0, z: 300}],
	['with nothing to smell', null]
])('nobody round about, %s: hardly any of the turned stands for more than 3 s', (_, scent) => {
	let sum = 0;

	for (let seed = 1; seed <= 10; seed++) {
		sum += share(scent, {x: 0, z: 0, yaw: 0, speed: 0}, seed);
	}

	console.log('standing share', sum / 10);
	expect(sum / 10).toBeLessThan(0.1);
});

const run = (seconds: number, me: Hunter, setUp: (game: Infection) => void): Infection['turned'] => {
	const random = createRandom(5);
	const game = createInfection({x: 0, z: 0});
	game.total = 6;
	game.scent = {x: 0, z: 300};

	for (let i = 0; i < 5; i++) {
		game.turned.push(createTurned({x: i * 0.7, z: -3}, 0, 0, 0, random));
	}

	setUp(game);

	for (let time = 0; time < seconds; time += 1 / 30) {
		// round the end of the wall, then on
		if (me.x < 20 && me.z < 20) {
			me.x += me.speed / 30;
		} else {
			me.z += me.speed / 30;
		}
		game.centre = {x: me.x, z: me.z};
		updateInfection(game, me, world, 1 / 30, random);
	}

	return game.turned;
};

it('follows the player who walks on, a body apart, out of the way of him and of the camera', () => {
	const me = {x: 0, z: 0, yaw: Math.PI / 2, speed: 3};
	const turned = run(60, me, () => {});

	for (const [i, one] of turned.entries()) {
		const far = Math.hypot(one.x - me.x, one.z - me.z);
		expect(far).toBeLessThan(Rules.roam + 12);
		expect(far).toBeGreaterThan(Rules.keepOff - 0.5);
		turned.slice(i + 1).forEach(other => expect(Math.hypot(one.x - other.x, one.z - other.z)).toBeGreaterThan(0.6));
	}
});

it('does not push for good at one it cannot get to', () => {
	const random = createRandom(9);
	const game = createInfection({x: 0, z: 0});
	game.total = 6;
	// a closed yard: seen by nobody, and no way in
	const yard = (x: number, z: number): boolean => Math.abs(x) < 4 && Math.abs(z - 30) < 4;
	const closed: InfectionWorld = {
		...world, allows: (x, z) => !yard(x, z), push: (from, x, z) => (!yard(x, z) ? {x, z} : !yard(x, from.z) ? {x, z: from.z} : !yard(from.x, z) ? {x: from.x, z} : {x: from.x, z: from.z}), canSee: (a, b) => !yard(a.x, a.z) === !yard(b.x, b.z)
	};
	game.humans.push({
		x: 0, z: 30, heading: 0, look: 0, walking: false, phase: 0, mood: 'calm', startle: 0, think: 1e9, safe: 0, ran: 0, goal: null, mind: 1e9, pace: 1
	});

	for (let i = 0; i < 5; i++) {
		game.turned.push(createTurned({x: i, z: 10}, 0, 0, 0, random));
	}

	const spots = game.turned.map(({x, z}) => ({x, z, since: 0, worst: 0}));

	for (let time = 0; time < 60; time += 1 / 30) {
		updateInfection(game, {x: 0, z: 0, yaw: 0, speed: 0}, closed, 1 / 30, random);
		game.turned.forEach((one, i) => {
			const spot = spots[i];

			if (Math.hypot(one.x - spot.x, one.z - spot.z) > 0.3) {
				Object.assign(spot, {x: one.x, z: one.z, since: time});
			}

			spot.worst = Math.max(spot.worst, time - spot.since);
		});
	}

	const share = spots.filter(spot => spot.worst > 3).length / spots.length;
	console.log('standing share behind walls', share);
	expect(share).toBeLessThan(0.21);
});

it('follows the player without getting onto his back, and leaves him the last bite (#855)', () => {
	const game = createInfection({x: 0, z: 0});
	const world: InfectionWorld = {
		scale: 1, allows: () => true, canSee: () => true, push: (from, x, z) => ({x, z}), floor: () => 0
	};
	const me: Hunter = {x: 0, z: 0, yaw: 0, speed: 0, stands: 0, feet: 0};
	const one = createTurned({x: 6, z: 0}, 0, 0, 0, () => 0.5);
	Object.assign(one, {y: 0, trail: {points: [{x: 0, z: 0, feet: 0}], next: 0}});
	game.turned.push(one);
	game.total = 1;

	for (let i = 0; i < 120; i++) {
		updateInfection(game, me, world, 1 / 30, () => 0.5);
		expect(Math.hypot(one.x, one.z)).toBeGreaterThan(0.9);
	}

	expect(one.trail).toBeUndefined();

	const human = createHuman({x: one.x + 0.5, z: one.z}, 0, () => 0.5);
	Object.assign(me, {x: human.x + 2, z: human.z});
	Object.assign(one, {wait: 0});
	game.humans.push(human);
	game.total = 2;
	updateInfection(game, me, world, 1 / 30, () => 0.5);
	expect(game.humans).toHaveLength(1);
});

it('bangs on a door in reach and does not stay standing in the doorway (#820)', () => {
	const door = {x: 8, z: 0};
	const withDoor: InfectionWorld = {
		scale: 1, allows: () => true, canSee: () => true, push: (from, x, z) => ({x, z}),
		door: ({x, z}) => (Math.hypot(x - door.x, z - door.z) < 1.9 ? door : null)
	};
	// a stroll that ends just here: one is left standing there, or walks on
	const endsAt = (x: number): Infection['turned'][number] => {
		const game = createInfection({x: 0, z: 0});
		const one = createTurned({x, z: 0}, 0, 0, 0, () => 0);
		Object.assign(one, {roams: true, goal: {x, z: 0, left: 1}, think: 1e9});
		game.turned.push(one);
		game.total = 2;
		updateInfection(game, {x: -30, z: 0, yaw: 0, speed: 0}, withDoor, 1 / 30, () => 0.2);

		return one;
	};

	const before = endsAt(door.x - 1.6);
	expect(before.act?.kind).toBe('bang');
	// towards the door: atan2(dx, dz)
	expect(before.act.way).toBeCloseTo(Math.PI / 2, 0);

	const inIt = endsAt(door.x - 0.5);
	expect(inIt.act).toBeUndefined();
	expect(Math.hypot(inIt.goal.x - door.x, inIt.goal.z - door.z)).toBeGreaterThan(Rules.doorway);
});
