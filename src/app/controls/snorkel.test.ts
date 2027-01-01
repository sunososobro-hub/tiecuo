import * as modelList from "~/resources/models.json";
import * as libraryFiles from "~/resources/libraryFiles.json";
import {getLife, SnorkelConfig} from "~/lib/scenery/snorkel";
import {Snorkel} from "./snorkel";
import {toMap} from "~/lib/scenery/island";
import {getReefDistance, isSnorkelPlace} from "~/lib/scenery/snorkel";

// a bottom falling away to the east of x = 0, a meter in ten, and a place that ends at x = 60
const snorkel = (): Snorkel => new Snorkel(x => -x / 10, x => x <= 60);
const walk = (s: Snorkel, x: number, seconds: number = 0.05, pitch: number = 0): number => {
	let eye: number = null;

	for (let t = 0; t < seconds; t += 0.05) {
		eye = s.update(x, 0, pitch, 0.05, false);
	}

	return eye;
};

describe('snorkelling off the reef (#1032)', () => {
	it('lies along the east of the island only', () => {
		const at = (x: number, z: number): boolean => {
			const map = toMap(x, z);

			return isSnorkelPlace(map.x, map.z);
		};

		expect(at(1040, -930)).toBe(true);
		expect(at(-1300, -800)).toBe(false);
		expect(at(1300, -930)).toBe(false);
		expect(getReefDistance(980, -930)).toBe(0);
	});

	it('goes from the shore into the water and out again without a jump', () => {
		const s = snorkel();

		expect(walk(s, -3)).toBe(null);
		expect(s.pace).toBe(1);

		let last = 1.6;

		for (let x = 0.5; x <= 50; x += 0.1) {
			const eye = walk(s, x);

			expect(Math.abs(eye - last)).toBeLessThan(0.11);
			last = eye;
		}

		expect(last).toBeCloseTo(0.6);
		expect(s.isIn).toBe(true);

		for (let x = 50; x >= 0.1; x -= 0.1) {
			const eye = walk(s, x);

			expect(Math.abs(eye - last)).toBeLessThan(0.11);
			last = eye;
		}

		expect(last).toBeCloseTo(1.59, 1);
		expect(walk(s, -0.1)).toBe(null);
		expect(s.isIn).toBe(false);
	});

	it('puts the face in when looking down, and does not let anybody swim out of the place', () => {
		const s = snorkel();

		walk(s, 2);
		walk(s, 4);
		walk(s, 6);
		walk(s, 8);
		walk(s, 12);
		walk(s, 16);
		walk(s, 20);
		expect(walk(s, 20, 3, 0.9)).toBeCloseTo(-0.25);
		expect(s.step({x: 60, z: 0}, 60.5, 1)).toEqual({x: 60, z: 1});
		// onto land walking has its say
		expect(s.step({x: 1, z: 0}, -1, 0)).toBe(null);
	});

	it('shows the two buttons only while floating (#1122)', () => {
		const s = snorkel();
		const shown: [string, string | null][] = [];
		const dock = {show: (key: string, label: string | null): number => shown.push([key, label])};

		walk(s, -1);
		s.showButton(dock, true);
		walk(s, 50);
		walk(s, 50, 2);
		s.showButton(dock, true);
		s.showButton(dock, false);

		expect(shown).toEqual([['Rise', null], ['Dive', null], ['Rise', '上升'], ['Dive', '下潛'], ['Rise', null], ['Dive', null]]);
	});

	it('stays at the depth it was left at, swims where it looks, and comes ashore (#1122)', () => {
		const s = snorkel();
		const keys = new Set<string>();
		const go = (x: number, seconds: number, pitch: number = 0): number => {
			let eye: number = null;

			for (let t = 0; t < seconds; t += 0.05) {
				eye = s.update(x, 0, pitch, 0.05, false, 0, keys);
			}

			return eye;
		};

		go(50, 2);
		keys.add('Space');
		const deep = go(50, 3);
		expect(deep).toBeLessThan(-2);
		keys.clear();
		expect(go(50, 60)).toBe(deep);

		keys.add('KeyE');
		expect(go(50, 0.5)).toBeGreaterThan(deep);
		keys.clear();
		keys.add('KeyQ');
		// never into the bottom, 5 meters down there
		expect(go(50, 20)).toBeCloseTo(-4.4);
		keys.clear();

		// looking up and going on
		let x = 50;
		let eye: number = null;

		for (let i = 0; i < 40; i++) {
			eye = go(x += 0.05, 0.05, -0.6);
		}

		expect(eye).toBeGreaterThan(-4);
		keys.add('KeyE');
		expect(go(x, 20)).toBeCloseTo(0.6);
		keys.clear();
		keys.add('Space');
		go(x, 3);
		keys.clear();

		// to the shore under water: lifted by the bottom, then standing
		while (x > 0.1) {
			const next = go(x -= 0.1, 0.05);

			expect(next).toBeGreaterThanOrEqual(Math.min(0.6, 0.6 - x / 10) - 1e-6);
		}

		expect(go(x, 2)).toBeCloseTo(1.6 - x / 10, 1);
		expect(go(-1, 0.05)).toBe(null);
	});
});

it('dulls the rest only while the eyes are under, and makes no sound on land (#1032)', () => {
	const s = snorkel();
	const muffled: number[] = [];
	const graph = {context: null as AudioContext, out: null as AudioNode, direct: null as AudioNode, quiet: false,
		muffle: (amount: number): number => muffled.push(amount)};

	walk(s, -1);
	s.playSound(graph);
	walk(s, 20, 4);
	s.playSound(graph);
	walk(s, 20, 3, 0.9);
	s.playSound(graph);
	s.playSound(graph);
	walk(s, -1);
	s.playSound(graph);

	expect(muffled).toEqual([1, 0]);
});

it('names only models the game has for the life under water, the turtle among them', () => {
	const kinds = Object.keys(SnorkelConfig.life) as (keyof typeof SnorkelConfig.life)[];
	const named = [...kinds.flatMap(getLife), ...SnorkelConfig.garden.life.fish, {model: SnorkelConfig.garden.life.turtle, size: 1}];

	expect(getLife('turtle')).toEqual([{model: 'greenTurtle', size: 1}]);
	expect(getLife('rock')).toEqual([]);
	expect(getLife('fish')).toHaveLength(4);
	expect(named.filter(({model, size}) => !(model in modelList.models) || !(size > 0.3 && size < 3))).toEqual([]);
});

it('has a simpler copy beside every one of them, also when the library cannot be reached (#1314)', () => {
	const paths = [...(['coral', 'grass', 'fish', 'turtle'] as const).flatMap(getLife)]
		.map(({model}) => (modelList.models as Record<string, {path: string}>)[model].path.replace('.glb', '_far.glb'));

	expect(paths.filter(path => !(path in libraryFiles))).toEqual([]);
});
