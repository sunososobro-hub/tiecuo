import * as modelList from "~/resources/models.json";
import {SnorkelConfig} from "~/lib/scenery/snorkel";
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

	it('shows the button only while floating, with the breath left', () => {
		const s = snorkel();
		const shown: (string | null)[] = [];
		const dock = {show: (_: string, label: string | null): number => shown.push(label)};

		walk(s, -1);
		s.showButton(dock, true);
		walk(s, 50);
		walk(s, 50, 2);
		s.showButton(dock, true);
		s.showButton(dock, false);

		expect(shown).toEqual([null, '按住下潛', null]);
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
	const named = Object.values(SnorkelConfig.life).filter(Boolean);

	expect(SnorkelConfig.life.turtle).toBe('greenTurtle');
	expect(named.filter(name => !(name in modelList.models))).toEqual([]);
});
