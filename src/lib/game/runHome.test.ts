import {createHiding, mostHidden, runHome, search, slipAway, Spot, spotKey, stepRunners, updateHiding} from './hiding';
import {bite, createHuman, createInfection, createTurned, Infection, InfectionWorld, settle, updateInfection} from './infection';

/** A street of houses, map units = metres: each a square of 8 m, the door in the middle of its south side */
const Homes: {x: number; z: number}[] = [];

for (let x = -40; x <= 40; x += 16) {
	for (const z of [-20, 20]) {
		Homes.push({x, z});
	}
}

const isIndoors = (x: number, z: number): boolean => Homes.some(h => Math.abs(x - h.x) < 4 && Math.abs(z - h.z) < 4);

const world: InfectionWorld = {
	scale: 1,
	allows: (x, z) => !isIndoors(x, z),
	push: (_from, x, z) => ({x, z}),
	canSee: (a, b) => {
		for (let i = 1; i < 12; i++) {
			const x = a.x + (b.x - a.x) * i / 12, z = a.z + (b.z - a.z) * i / 12;

			if (isIndoors(x, z) && !isIndoors(a.x, a.z) && !isIndoors(b.x, b.z)) {
				return false;
			}
		}

		return true;
	}
};

const spots: Spot[] = Homes.flatMap(h => [-2, 0, 2].map((dx): Spot => ({
	kind: 'wardrobe', x: h.x + dx, z: h.z + 2, floor: 0, heading: Math.PI, door: {x: h.x, z: h.z - 4, inX: 0, inZ: 1}
})));

const rng = (seed: number) => (): number => (seed = seed * 16807 % 2147483647) / 2147483647;

/** A player who goes to whoever is nearest, searches and bites */
function play(seed: number): {over: boolean; seconds: number; ran: number; streetCrouch: number; most: number; hid: number} {
	const random = rng(seed);
	const game: Infection = createInfection({x: 0, z: 0});

	for (let i = 0; i < 10; i++) {
		game.humans.push(createHuman({x: -30 + i * 6, z: random() * 8 - 4}, 0, random));
	}

	game.total = 11;
	game.turned.push(createTurned({x: 0, z: 0}, 0, 0, 0, random));
	const hiding = createHiding();
	const me = {x: 0, z: 0, yaw: 0, speed: 3.9};
	let ran = 0, streetCrouch = 0, seconds = 0, most = 0;
	const seen = new Set<unknown>();

	for (; seconds < 600 && !game.isOver; seconds += 0.1) {
		runHome(hiding, game, spots, me, world);
		ran += stepRunners(hiding, me, world, 0.1, random).length;
		slipAway(hiding, game, spots, me, world, 0.1, random);
		updateInfection(game, me, world, 0.1, random);
		updateHiding(hiding, game, me, world, 0.1);
		streetCrouch += game.humans.filter(h => !h.held && h.mood === 'hide').length * 0.1;
		const homes = new Map<string, number>();
		hiding.hiders.forEach(({spot}) => homes.set(spotKey(spot.door), (homes.get(spotKey(spot.door)) ?? 0) + 1));
		most = Math.max(most, ...homes.values());
		hiding.hiders.forEach(h => seen.add(h.human));

		const prey = [...game.humans].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];

		if (prey) {
			const far = Math.hypot(prey.x - me.x, prey.z - me.z);
			const step = Math.min(far, 0.39);
			me.yaw = Math.atan2(prey.z - me.z, prey.x - me.x);
			me.x += far ? (prey.x - me.x) / far * step : 0;
			me.z += far ? (prey.z - me.z) / far * step : 0;

			const hider = hiding.hiders.find(one => one.human === prey && one.phase === 'hidden');

			if (hider && far < 2) {
				search(hiding, hider.spot);
			}

			bite(game, me, world, random);
		}

		settle(game);
	}

	return {over: game.isOver, seconds, ran, streetCrouch, most, hid: seen.size};
}

test('they run into houses, several into one, none crouches in the street, and every game ends', () => {
	const games = Array.from({length: 20}, (_, i) => play(i + 7));
	const mean = (of: (g: ReturnType<typeof play>) => number): number => games.reduce((sum, g) => sum + of(g), 0) / games.length;

	if (process.env.SHOW) {
		console.log({
			over: games.filter(g => g.over).length, seconds: mean(g => g.seconds), ranIn: mean(g => g.ran), hid: mean(g => g.hid),
			streetCrouch: mean(g => g.streetCrouch), nest: Math.max(...games.map(g => g.most))
		});
	}

	expect(games.every(g => g.over)).toBe(true);
	expect(games.every(g => g.streetCrouch === 0)).toBe(true);
	expect(mean(g => g.ran)).toBeGreaterThan(1);
	expect(Math.max(...games.map(g => g.most))).toBeGreaterThanOrEqual(2);
	expect(Math.max(...games.map(g => g.most))).toBeLessThanOrEqual(4);
});

test('nobody makes for a door the player stands at', () => {
	const game = createInfection({x: 0, z: 0});
	const hiding = createHiding();
	game.humans.push(createHuman({x: 0, z: 10}, 0, rng(3)));
	game.humans[0].mood = 'flee';
	runHome(hiding, game, spots, {x: 0, z: 15}, world);
	expect(hiding.runners.length).toBe(1);
	expect(Math.hypot(hiding.runners[0].spot.door.x, hiding.runners[0].spot.door.z - 15)).toBeGreaterThan(4);
	expect(mostHidden(spots.length)).toBe(10);
});

test('finding one sends the housemates out by the farthest window, and they do not run back in (#812)', () => {
	const near = {inside: {x: 0, z: 17}, outside: {x: 0, z: 15}, sill: 1};
	const far = {inside: {x: 3.5, z: 20}, outside: {x: 5, z: 20}, sill: 1};
	const open: InfectionWorld = {...world, canSee: () => true};
	const home: Spot[] = [-2, 2].map((dx): Spot => ({
		kind: 'wardrobe', x: dx, z: 22, floor: 0, heading: Math.PI, door: {x: 0, z: 16, inX: 0, inZ: 1},
		home: {walls: [], x: 0, z: 0, floor: 0, top: 3, exits: [near, far]}
	}));
	const game = createInfection({x: 0, z: 0});
	const hiding = createHiding();
	const me = {x: -3, z: 22};

	for (const spot of home) {
		const human = createHuman({x: spot.x, z: spot.z}, 0, rng(5));
		Object.assign(human, {held: 'hidden', mood: 'hide'});
		game.humans.push(human);
		hiding.hiders.push({human, spot, phase: 'hidden', time: 0, breath: 9, shake: 9, shaking: 0});
	}

	const [found, mate] = game.humans;
	search(hiding, home[0]);

	for (let i = 0; i < 100 && !hiding.bolting.length; i++) {
		updateHiding(hiding, game, me, open, 0.1);
	}

	expect(hiding.bolting[0].human).toBe(mate);
	expect(hiding.bolting[0].exit).toBe(far);
	expect(hiding.opening.has(spotKey(home[1]))).toBe(true);

	for (let i = 0; i < 100; i++) {
		updateHiding(hiding, game, me, open, 0.1);
	}

	expect(hiding.bolting.length).toBe(0);
	expect([mate.held, found.held]).toEqual([undefined, undefined]);
	expect(mate.x).toBeCloseTo(5);

	runHome(hiding, game, home.map(spot => ({...spot, x: spot.x + 0.4, z: 23})), {x: -30, z: 0}, open);
	expect(hiding.runners.length).toBe(0);
});
