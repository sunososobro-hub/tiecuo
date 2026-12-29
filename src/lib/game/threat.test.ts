import {describe, expect, it} from "@jest/globals";
import {createDead, dodgeLunges, strikeDead, updateDead} from "./dead";
import {findCues, pickThreat, turnStep} from "./threat";
import {Tuning} from "./tuning";

const me = {x: 0, z: 0};
const all = (): boolean => true;

describe('the dead behind (#712)', () => {
	it('turns to one behind, and not while there is one in front', () => {
		const behind = createDead(-6, 0, 0);
		expect(pickThreat([behind], me, 0, 1, all)).toBe(behind);
		expect(pickThreat([behind, createDead(10, 0, 0)], me, 0, 1, all)).toBeNull();
		expect(pickThreat([behind], me, 0, 1, () => false)).toBeNull();
	});

	it('takes the one charging before one a little nearer', () => {
		const slow = createDead(-6, 0, 0);
		const runner = createDead(0, 8, 0);
		Object.assign(runner, {runner: true, goal: {x: 0, z: 0, left: 5, run: true}});
		expect(pickThreat([slow, runner], me, 0, 1, all)).toBe(runner);
	});

	it('turns right round in about a quarter of a second, not at once', () => {
		expect(Math.abs(turnStep(0, Math.PI, 1 / 60))).toBeLessThan(0.3);
		let yaw = 0;

		for (let i = 0; i < 16; i++) {
			yaw += turnStep(yaw, Math.PI - 0.01, 1 / 60);
		}

		expect(yaw).toBeCloseTo(Math.PI - 0.01);
	});

	it('points only at those out of sight, the nearest few', () => {
		const herd = [createDead(5, 0, 0), createDead(-3, 0, 0), createDead(0, -4, 0), createDead(0, 5, 0), createDead(-5, 5, 0)];
		const cues = findCues(herd, me, 0, 1, 0.7, () => false);
		expect(cues.length).toBe(3);
		expect(Math.abs(cues[0].bearing)).toBeCloseTo(Math.PI);
		expect(cues[0].strength).toBeGreaterThan(cues[2].strength);
		expect(findCues([createDead(-15, 0, 0)], me, 0, 1, 0.7, () => false)).toEqual([]);
		expect(findCues([createDead(-15, 0, 0)], me, 0, 1, 0.7, () => true).length).toBe(1);
	});

	it('points at nobody when the count is set to none', () => {
		const {cueCount} = Tuning.game;
		Tuning.game.cueCount = 0;
		expect(findCues([createDead(-3, 0, 0)], me, 0, 1, 0.7, () => false)).toEqual([]);
		Tuning.game.cueCount = cueCount;
	});

	it('is knocked back by a round, seen but not thrown', () => {
		const herd = [createDead(3, 0, 0)];
		strikeDead(herd, herd[0], 'smg', 0, 0, 1);
		expect(herd[0].x - 3).toBeGreaterThan(0.15);
		expect(herd[0].x - 3).toBeLessThan(0.5);
		expect(herd[0].stagger).toBeGreaterThan(0);
	});
});

describe('stepping aside (#713)', () => {
	it('leaves a lunge in the air: it stumbles on and cannot take hold', () => {
		const lunging = createDead(0.8, 0, 0);
		Object.assign(lunging, {lunge: 0.3, wait: 2});
		const far = createDead(8, 0, 0);
		expect(dodgeLunges([lunging, far], {x: 0, z: 0}, 1)).toBe(1);
		const grabbed: typeof lunging[] = [];
		const world = {scale: 1, prey: [{x: 0, z: 1.6, noise: 6, grabbable: true}], light: null as null, night: false, allows: (): boolean => true, grabbed};

		for (let i = 0; i < 60; i++) {
			updateDead([lunging], world, 1 / 60);
		}

		expect(grabbed).toEqual([]);
		expect(lunging.x).toBeLessThan(0);
		expect(Math.abs(lunging.z)).toBeLessThan(0.05);
		expect(lunging.stumble).toBeCloseTo(0.5);
	});
});
