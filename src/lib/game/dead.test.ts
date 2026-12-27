import {aimsAtHead, createDead, DeadApart, PlayerApart, separate, DeadWorld, findTarget, notices, strikeDead, updateDead} from "./dead";
import {createHealth, describeWound, hurt, passWound} from "./health";
import {createSurvivor, describeSurvivor, isDead} from "./hunger";

const world = (over: Partial<DeadWorld> = {}): DeadWorld => ({
	scale: 1, prey: [], light: null, night: false, allows: () => true, ...over
});

describe('the dead', () => {
	it('see ahead, not behind, and less far at night', () => {
		const dead = createDead(0, 0, 0, 0);

		expect(notices(dead, {x: 0, z: 10, noise: 0}, world())).toBe(true);
		expect(notices(dead, {x: 0, z: -10, noise: 0}, world())).toBe(false);
		expect(notices(dead, {x: 0, z: 10, noise: 0}, world({night: true}))).toBe(false);
		expect(notices(dead, {x: 0, z: -5, noise: 6}, world())).toBe(true);
	});

	it('walk slowly to their prey and bite', () => {
		const herd = [createDead(0, 0, 0, 0)];
		const w = world({prey: [{x: 0, z: 5, noise: 0}]});

		updateDead(herd, w, 1, () => 0.5);
		expect(herd[0].z).toBeCloseTo(0.75);

		let bitten: number[] = [];

		for (let i = 0; i < 100 && !bitten.length; i++) {
			bitten = updateDead(herd, w, 0.1, () => 0.5);
		}

		expect(bitten).toEqual([0]);
	});

	it('some run at the player, and at nobody else; a blow stops them (#614)', () => {
		const run = (grabbable: boolean, runner: boolean): number => {
			const herd = [createDead(0, 0, 0, 0, {runner})];
			updateDead(herd, world({prey: [{x: 0, z: 10, noise: 0, grabbable}]}), 1, () => 0.5);

			return herd[0].z;
		};

		expect(run(true, true)).toBeCloseTo(5);
		expect(run(true, false)).toBeCloseTo(0.75);
		expect(run(false, true)).toBeCloseTo(0.75);

		const herd = [createDead(0, 5, 0, Math.PI, {runner: true})];
		strikeDead(herd, herd[0], 'pistol', 0, 0, 1);
		const {z} = herd[0];
		updateDead(herd, world({prey: [{x: 0, z: 0, noise: 10, grabbable: true}]}), 0.1, () => 0.5);
		expect(herd[0].z).toBe(z);
	});

	it('run from as far as they see, and a pistol still stops the fastest in time (#614)', () => {
		// it sees the player at once; the thumb needs a second, then a shot every 0.6 s into the body
		for (const [sight, night] of [[14, false], [7, true]] as [number, boolean][]) {
			const herd = [createDead(0, sight - 0.1, 0, Math.PI, {runner: true, pace: 1.28})];
			const here = world({prey: [{x: 0, z: 0, noise: 0, grabbable: true}], night, grabbed: []});
			let nextShot = 1;

			for (let time = 0; time < 5 && herd.length; time += 0.05) {
				updateDead(herd, here, 0.05, () => 0.5);

				if (time >= nextShot) {
					strikeDead(herd, herd[0], 'pistol', 0, 0, 1);
					nextShot += 0.6;
				}
			}

			expect(here.grabbed).toHaveLength(0);
			expect(herd).toHaveLength(0);
		}
	});

	it('bring the ones beside them along', () => {
		const herd = [createDead(0, 0, 0, 0), createDead(3, 0, 0, Math.PI)];
		updateDead(herd, world({prey: [{x: 0, z: 10, noise: 0}]}), 0.1, () => 0.5);

		expect(herd[1].goal).not.toBeNull();
	});

	it('come to a light at night only', () => {
		const herd = [createDead(0, 0, 0, 0)];
		updateDead(herd, world({light: {x: 40, z: 0}}), 1, () => 0.5);
		expect(herd[0].goal).toBeNull();
		updateDead(herd, world({light: {x: 40, z: 0}, night: true}), 1, () => 0.5);
		expect(herd[0].x).toBeGreaterThan(0);
	});

	it('fall after enough blows', () => {
		const herd = [createDead(0, 1, 0)];
		const target = findTarget(herd, 0, 0, 1);

		expect(strikeDead(herd, target, 'tool', 0, 0, 1)).toBe(false);
		expect(strikeDead(herd, target, 'tool', 0, 0, 1)).toBe(true);
		expect(herd).toHaveLength(0);
	});
});

describe('wounds', () => {
	it('turns a while after the bite, not at once', () => {
		const health = createHealth();
		const survivor = createSurvivor();

		expect(hurt(health, 'bite', 100)).toBe(true);
		expect(hurt(health, 'cut', 100)).toBe(false);
		expect(passWound(health, survivor, 199)).toBe(false);
		expect(describeWound(health, 100)).toContain('被咬');
		expect(passWound(health, survivor, 2)).toBe(true);
		expect(isDead(survivor)).toBe(true);
		expect(describeSurvivor(survivor, 100)).toContain('殭屍');
	});
});

test('the dead make way for each other and for the player', () => {
	const herd = [createDead(0, 0, 0), createDead(0.1, 0, 0)];

	separate(herd, null, 1);
	expect(Math.hypot(herd[1].x - herd[0].x, herd[1].z - herd[0].z)).toBeCloseTo(DeadApart);

	const one = [createDead(5.1, 0, 0)];

	separate(one, {x: 5, z: 0}, 1);
	expect(one[0].x).toBeCloseTo(5 + PlayerApart);
});

describe('shooting (#550)', () => {
	const shoot = (weapon: 'pistol' | 'rifle' | 'worn_pistol' | 'worn_carbine', head: boolean = false): number => {
		const herd = [createDead(10, 0, 0)];
		let shots = 1;

		while (!strikeDead(herd, herd[0], weapon, 0, 0, 1, head)) {
			shots++;
		}

		return shots;
	};

	it('takes three pistol or two rifle shots in the body, one in the head', () => {
		expect([shoot('pistol'), shoot('worn_pistol'), shoot('rifle'), shoot('worn_carbine')]).toEqual([3, 3, 2, 2]);
		expect([shoot('pistol', true), shoot('rifle', true)]).toEqual([1, 1]);
	});

	it('sees a head only when the middle of the picture lies on it', () => {
		const eye = {x: 0, y: 1.7, z: 0};
		const target = {x: 10, z: 0};

		expect(aimsAtHead(eye, 0, 0, target, 0, 1)).toBe(true);
		// looking down at the chest
		expect(aimsAtHead(eye, 0, Math.atan2(0.6, 10), target, 0, 1)).toBe(false);
		// beside the head, though still on the body
		expect(aimsAtHead(eye, 0.06, 0, target, 0, 1)).toBe(false);
		expect(aimsAtHead(eye, 0, -0.05, target, 0, 1)).toBe(false);
	});
});
