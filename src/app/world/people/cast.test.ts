import '../../../../partmoor/motion.js';
import {PeopleBodies} from "./PeopleLoader";
import Cast, {ArmLook} from "./Cast";
import {Hurt} from "~/lib/game/inspect";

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

/** A straight arm of the person's own right, 4 cm thick, from the elbow down */
function armMesh(): PartmoorPerson['mesh'] {
	const [position, normal, joints, weights, indices]: number[][] = [[], [], [], [], []];

	for (let row = 0; row <= 6; row++) {
		for (let c = 0; c < 10; c++) {
			const angle = c / 5 * Math.PI;
			const down = row / 6;
			const i = row * 10 + c;
			const next = row * 10 + (c + 1) % 10;
			position.push(-0.22 - 0.04 * down + Math.cos(angle) * 0.04, 1.1 - 0.23 * down, Math.sin(angle) * 0.04);
			normal.push(Math.cos(angle), 0, Math.sin(angle));
			joints.push(7, 8, 0, 0);
			weights.push(255 - Math.round(down * 255), Math.round(down * 255), 0, 0);

			if (row < 6) {
				indices.push(i, next, i + 10, next, next + 10, i + 10);
			}
		}
	}

	return {
		position: new Float32Array(position), normal: new Float32Array(normal), uv: new Float32Array(140), color: new Float32Array(210),
		joints: new Uint8Array(joints), weights: new Uint8Array(weights), indices: new Uint32Array(indices)
	};
}

test('a hidden bite is only seen while the arm is held up', () => {
	const mesh = armMesh();
	const sleeved = {mesh: {}, gloved: null as Float32Array};
	const cast = new Cast({
		...bodies,
		models: [{mesh, bones, gloved: null, tall: 1, sleeved}],
		wounds: {},
		motions: {...motions, ShowArmL: clip('ShowArmL')}
	} as unknown as PeopleBodies, null, null, () => 0);
	const who = {};
	const hurt: Hurt = {kind: 'bite', arm: 'right', spot: 1, cover: 'sleeves'};
	const look = (arms: ArmLook): Cast['shown'][0] => {
		cast.begin();
		cast.putPerson(who, 0, false, place, null, {L: 0, R: 0}, arms);
		cast.update(0.1, place);

		return cast.shown[0];
	};

	expect(look({hurt, isShowing: false}).worn).toBeUndefined();
	expect(look({hurt, isShowing: false}).costume.mesh).toBe(sleeved.mesh);

	const shown = look({hurt, isShowing: true});
	expect(shown.costume.mesh).toBe(mesh);
	expect(shown.worn.isOnSkin).toBe(true);

	const bandaged = {...hurt, cover: 'bandage' as const};
	expect(look({hurt: bandaged, isShowing: false}).worn.isOnSkin).toBe(false);
	// the bite is on the same spot of the same arm as before
	expect(look({hurt: bandaged, isShowing: true}).worn).toBe(shown.worn);
	expect(look({hurt: {...hurt, kind: 'none', cover: 'open'}, isShowing: true}).worn).toBeUndefined();
});
