import {createDead, Dead, DeadWorld, updateDead} from "./dead";
import {pushOff, pushStrength, pushTargets} from "./push";
import {Tuning} from "./tuning";

const me = {x: 0, z: 0};
const anywhere = (): boolean => true;
/** So many of them in a ring, 0.8 m off */
const ring = (count: number): Dead[] => Array.from({length: count}, (_, i) => {
	const at = i / count * Math.PI * 2;

	return createDead(Math.sin(at) * 0.8, Math.cos(at) * 0.8, 0, at + Math.PI);
});
const distanceOf = (dead: Dead): number => Math.hypot(dead.x, dead.z);
const pushAll = (herd: Dead[]): void => pushOff(pushTargets(herd, me, 1), me, 1, anywhere);

describe('pushing them off (#743)', () => {
	it('drives one well off, and it reels for a second', () => {
		const herd = ring(1);
		herd[0].lunge = 0.3;
		pushAll(herd);

		expect(distanceOf(herd[0])).toBeCloseTo(0.8 + Tuning.game.pushDistance);
		expect([herd[0].stagger, herd[0].lunge]).toEqual([Tuning.game.pushStagger, 0]);
	});

	it('gives less with three, and only a little room with six, to every one around', () => {
		const [three, six] = [ring(3), ring(6)];
		pushAll(three);
		pushAll(six);

		expect(new Set(three.map(dead => distanceOf(dead).toFixed(6))).size).toBe(1);
		expect(distanceOf(three[0])).toBeLessThan(0.8 + Tuning.game.pushDistance);
		expect(distanceOf(three[0])).toBeGreaterThan(distanceOf(six[0]));
		expect(distanceOf(six[0])).toBeCloseTo(0.8 + Tuning.game.pushCrowdDistance);
		expect(six[0].stagger).toBeCloseTo(Tuning.game.pushCrowdStagger);
		expect(pushStrength(20)).toEqual(pushStrength(Tuning.game.pushCrowd));
	});

	it('nobody can lunge while it reels', () => {
		const herd = ring(1);
		const world: DeadWorld & {lunged: Dead[]} = {
			scale: 1, prey: [{...me, noise: 5, grabbable: true}], light: null, night: false, allows: anywhere, lunged: []
		};
		pushAll(herd);
		herd[0].x = 0;
		herd[0].z = 0.8;
		updateDead(herd, world, 0.1);

		expect(world.lunged).toEqual([]);
	});

	it('reaches neither the far ones, the ones behind a wall, nor those that have hold', () => {
		const [near, far, held] = [createDead(0, 1.4, 0), createDead(0, 1.6, 0), createDead(1, 0, 0)];
		held.holding = true;

		expect(pushTargets([near, far, held], me, 1)).toEqual([near]);
		expect(pushTargets([near], me, 1, () => false)).toEqual([]);
	});

	it('stops at a wall', () => {
		const dead = createDead(0, 0.8, 0);
		pushOff([dead], me, 1, (x, z) => z < 1.3);

		expect(dead.z).toBeGreaterThan(1);
		expect(dead.z).toBeLessThan(1.3);
	});
});
