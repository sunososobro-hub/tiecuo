import {coachStep, createPuffs} from "./firstBite";
import {
	bite, createHuman, createInfection, fleeSpeed, Human, Hunter, InfectionWorld, isPanting, isStaggering, Rules, updateInfection
} from "./infection";
import {Tuning} from "./tuning";

const open: InfectionWorld = {scale: 1, allows: () => true, push: (from, x, z) => ({x, z}), canSee: () => true};

const random = (): number => 0.5;

const one = (more: Partial<Human> = {}): Human => Object.assign(createHuman({x: 14, z: 0}, 0, random), {
	heading: Math.PI / 2, way: Math.PI / 2, walking: true, mind: 1e9, think: 0
}, more);

/** The player runs straight at them and bites; seconds it took */
function chase(human: Human, seconds: number, stopAt: number = 0): {bitten: number | null; panted: boolean; staggered: boolean} {
	const game = createInfection({x: 0, z: 0});
	game.humans.push(human);
	game.total = 1;
	const me: Hunter = {x: 0, z: 0, yaw: 0, speed: 6.5 * Rules.playerShare};
	let panted = false;
	let staggered = false;

	for (let t = 0; t < seconds; t += 0.05) {
		const far = Math.hypot(human.x - me.x, human.z - me.z);

		if (far > stopAt) {
			const step = Math.min(far, me.speed * 0.05);
			me.yaw = Math.atan2(human.z - me.z, human.x - me.x);
			me.x += (human.x - me.x) / far * step;
			me.z += (human.z - me.z) / far * step;
		}

		game.centre = {x: me.x, z: me.z};
		updateInfection(game, me, open, 0.05, random);
		panted = panted || isPanting(human);
		staggered = staggered || isStaggering(human);

		if (bite(game, me, open, random)) {
			return {bitten: t, panted, staggered};
		}
	}

	return {bitten: null, panted, staggered};
}

test('one thing at a time: walk, come near, bite', () => {
	expect([14, 5, 1.5].map(coachStep)).toEqual(['walk', 'near', 'bite']);
});

test('the easy one is bitten well within half a minute', () => {
	expect(chase(one({easy: true}), 30).bitten).toBeLessThan(10);
});

test('the easy one does not notice from afar', () => {
	const human = one({easy: true, heading: -Math.PI / 2, way: -Math.PI / 2});
	chase(human, 1, 100);
	expect(human.mood).toBe('calm');
});

test('the dash eases into a jog and then a stagger, never a sudden stop', () => {
	const speed = (ran: number): number => fleeSpeed(one({ran}));
	let last = speed(0);

	for (let ran = 0; ran <= Tuning.winded.after; ran += 0.1) {
		expect(last - speed(ran)).toBeLessThan(0.2);
		last = speed(ran);
	}

	expect(speed(0)).toBeCloseTo(Rules.flee);
	expect(last).toBeCloseTo(Tuning.winded.stagger);
});

test('one chased long staggers, bends over to pant, and is run down', () => {
	const human = one({mood: 'flee', ran: Tuning.winded.after - Tuning.winded.fade - 0.5});
	const done = chase(human, 30);
	expect(done.staggered).toBe(true);
	expect(done.bitten).not.toBeNull();
	// left alone at a distance they pant, then only jog, slower than the player
	const tired = one({mood: 'flee', ran: Tuning.winded.after + 1});
	expect(chase(tired, 1, 100).panted).toBe(true);
	chase(tired, Tuning.winded.bent, 100);
	expect(fleeSpeed(tired)).toBeLessThanOrEqual(Rules.tired);
});

test('the words take turns', () => {
	const next = createPuffs();
	expect(new Set([next(), next(), next(), next()]).size).toBe(4);
});
