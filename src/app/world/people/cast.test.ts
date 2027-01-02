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

test('a player thrown off a scooter starts on the seat, flies, lies still and gets up', () => {
	const cast = new Cast(bodies, null, null, () => 5, () => 0);
	const me = {};
	const frame = (): PartmoorMan => {
		cast.begin();
		cast.putPlayer(me, null, 0, {...place, y: 5, turn: 0.4});
		cast.update(1 / 30, place);

		return cast.shown[0].man;
	};

	expect(cast.throwPlayer({x: 0, y: 2, z: 5}, 1.1)).toBeNull();
	frame();
	const doll = cast.throwPlayer({x: 0, y: 2, z: 5}, 1.1);
	const man = frame();
	const knee = 4 * 12;
	// the knees are ahead of the hips, not under them
	const kneeAt = [0, 4, 8].map(row => man.bones[knee + row] * -0.12 + man.bones[knee + row + 1] * 0.5 + man.bones[knee + row + 3]);
	const hipAt = [0, 4, 8].map(row => man.bones[row + 1] * 0.89 + man.bones[row + 3]);
	expect(Math.hypot(kneeAt[0] - hipAt[0], kneeAt[2] - hipAt[2])).toBeGreaterThan(0.25);

	const states = new Set<string>();

	for (let i = 0; i < 600 && doll.state !== 'up'; i++) {
		expect(man.bones.every(Number.isFinite)).toBe(true);
		states.add(doll.state);
		frame();
		doll.state === 'lying' && doll.rise();
	}

	expect([...states]).toEqual(['falling', 'lying', 'rising'].filter(state => states.has(state)));
	expect(doll.state).toBe('up');
	expect(man.z).toBeGreaterThan(1.5);
	cast.endThrow();
	cast.begin();
	cast.putPlayer(me, null, 0, {...place, x: 9, y: 5});
	cast.update(1 / 30, place);
	expect(cast.shown[0].man.x).toBe(9);
});

test('one of the dead on a scooter is the same one that walks, sat down with the hands on the grips (#787)', () => {
	const mesh = armMesh();
	const cast = new Cast({...bodies, models: [{...bodies.models[0], mesh}]}, null, null, () => 0);
	const me = {};
	const frame = (ride: boolean): Cast['shown'][number] => {
		cast.begin();
		ride ? cast.putRider(me, 0, {...place, y: 2, pitch: 0, lean: 0}) : cast.putDead(me, 0, place, 0, 0, null);
		cast.update(0.1, place);

		return cast.shown[0];
	};
	const walking = frame(false).costume;
	const rider = frame(true);

	expect(cast.shown.length).toBe(1);
	expect(rider.costume.picture).toBe(walking.picture);
	expect(rider.costume.color).toBe(walking.color);
	expect(rider.costume.mesh.uv).toBe(walking.mesh.uv);
	expect(rider.man.y).toBe(2);
	// where the joint of the right hand is now: just behind and above the right grip
	const [x, y, z] = [0, 4, 8].map(row => {
		const [a, b, c, d] = Array.from(rider.man.bones.subarray(14 * 12 + row, 14 * 12 + row + 4));

		return a * at[14][0] + b * at[14][1] + c * at[14][2] + d;
	});
	expect(x).toBeGreaterThan(0.15);
	expect(y).toBeGreaterThan(0.85);
	expect(y).toBeLessThan(1.1);
	expect(z).toBeGreaterThan(0.2);
	expect(z).toBeLessThan(0.45);

	expect(frame(false).costume).toBe(walking);
});

test('of the island nobody has the finest body, there are too many of them', () => {
	const [near, middle, far] = [{}, {}, {}];
	const person = {...bodies.models[0], mesh: near, farther: [middle, far], relief: null as ImageBitmap, surface: null as ImageBitmap};
	const cast = new Cast({...bodies, models: [person]} as unknown as PeopleBodies, null, null, () => 0);

	cast.begin();
	cast.putFolk({}, 0, {isBald: false}, place, null, false, 0, 0);
	cast.putPerson({}, 0, false, place, null, null);

	const [folk, other] = cast.shown.map(({costume}) => costume);

	expect([folk.mesh, ...folk.farther]).toEqual([middle, far]);
	expect(folk.mesh).toBe(middle);
	expect(other.mesh).toBe(near);
});
