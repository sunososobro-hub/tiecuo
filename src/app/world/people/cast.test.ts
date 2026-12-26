import '../../../../partmoor/motion.js';
import Cast from "./Cast";
import {PeopleBodies} from "./PeopleLoader";

const names = ['Root', 'Chest', 'Head', 'Thigh.L', 'Shin.L', 'Foot.L', 'UpperArm.L', 'Forearm.L', 'Grip.L', 'Thigh.R', 'Shin.R', 'Foot.R', 'UpperArm.R', 'Forearm.R', 'Grip.R'];
const parents = [-1, 0, 1, 0, 3, 4, 1, 6, 7, 0, 9, 10, 1, 12, 13];
const heights = [0, 1.06, 1.47, 0.89, 0.5, 0.07, 1.33, 1.1, 0.87, 0.89, 0.5, 0.07, 1.33, 1.1, 0.87];
const sides = [0, 0, 0, -0.11, -0.12, -0.13, -0.17, -0.22, -0.26, 0.11, 0.12, 0.13, 0.17, 0.22, 0.26];
const at = names.map((_, i) => [sides[i], heights[i], 0]);
const bones = names.map((name, i) => ({
	name, parent: parents[i], at: at[i], position: parents[i] < 0 ? at[i] : at[i].map((v, k) => v - at[parents[i]][k])
}));
/** Standing still for a second, or falling on the back */
const clip = (name: string, falls: boolean = false): object => ({
	name, seconds: 1, metres: name === 'Walk' ? 1.2 : 0, frames: 10, move: new Float32Array(33),
	turn: falls ? {Root: Float32Array.from({length: 44}, (_, i) => [Math.sin(-i / 40), 0, 0, Math.cos(-i / 40)][i % 4])} : {}
});
const motions = Object.fromEntries(['Idle', 'Walk', 'Run', 'ZIdle', 'ZWalk', 'ZBite'].map(name => [name, clip(name)]).concat([['Turn', clip('Turn', true)]]));
const bodies = {models: [{mesh: {}, bones, gloved: null, tall: 1}], picture: null, motions} as unknown as PeopleBodies;
const place = {x: 0, y: 0, z: 0, turn: 0, scale: 1};

test('one struck down lies there for a while and is gone then', () => {
	const cast = new Cast(bodies, null, null, () => 0);
	const dead = {};
	const frame = (alive: boolean): number => {
		cast.begin();
		alive && cast.putDead(dead, 0, place, 0, 0, null);
		cast.update(0.1, place);

		return cast.shown.length;
	};

	expect(frame(true)).toBe(1);
	cast.fell(dead);
	expect(frame(false)).toBe(1);

	for (let i = 0; i < 270; i++) {
		frame(false);
	}

	expect(cast.shown[0].man.y).toBeLessThan(0);

	for (let i = 0; i < 30; i++) {
		frame(false);
	}

	expect(cast.shown.length).toBe(0);
});

test('a hand with a bag is at the side of the body', () => {
	const cast = new Cast(bodies, null, null, () => 0);
	cast.begin();
	const man = cast.putPerson({}, 0, false, place, null, {L: 0, R: 1});
	cast.update(0.1, place);

	expect(man.hand('R').x).toBeGreaterThan(0.2);
	expect(man.hand('R').y).toBeCloseTo(0.87, 1);
});
