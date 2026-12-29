import {createTrigger, getClimb, letGo, pull, scatter, stepTrigger, Trigger} from "./autofire";
import {getAimSpread} from "./aim";
import {holdOnlyGuns, nextOnlyGun} from "./onlyGun";
import {aimsAtBody, BlowsToFell, createDead, strikeDead} from "./dead";
import {shootThrough} from "./fight";
import type {Arms} from "./arms";
import type {Rounds} from "./guns";
import {Tuning} from "./tuning";

/** Rounds that leave in so many seconds, at so many frames a second */
function hold(trigger: Trigger, seconds: number, fps: number, rounds: number = Infinity): number {
	let shots = 0;

	for (let i = 0; i < Math.round(seconds * fps); i++) {
		shots += stepTrigger(trigger, 1 / fps, rounds - shots);
	}

	return shots;
}

describe('holding the trigger (#571)', () => {
	it.each([20, 30, 60, 144])('keeps eleven a second at %i frames a second', fps => {
		const trigger = createTrigger();
		pull(trigger);
		expect(stepTrigger(trigger, 1 / fps, 30)).toBe(1);
		const shots = hold(trigger, 2, fps);
		expect(shots).toBeGreaterThanOrEqual(21);
		expect(shots).toBeLessThanOrEqual(23);
	});

	it('stops when let go, and one tap is one shot even inside one frame', () => {
		const trigger = createTrigger();
		pull(trigger);
		hold(trigger, 0.5, 60);
		letGo(trigger);
		expect(hold(trigger, 1, 60)).toBe(0);

		pull(trigger);
		letGo(trigger);
		expect(hold(trigger, 1, 60)).toBe(1);
	});

	it('stops with the last round, waits for the magazine, and goes on while still held', () => {
		const trigger = createTrigger();
		pull(trigger);
		expect(hold(trigger, 5, 60, 30)).toBe(30);
		expect(hold(trigger, 1.5, 60, 0)).toBe(0);
		expect(hold(trigger, 1, 60, 30)).toBeGreaterThan(9);
	});

	it('does not make up for a stall', () => {
		const trigger = createTrigger();
		pull(trigger);
		stepTrigger(trigger, 0.01, 30);
		expect(stepTrigger(trigger, 5, 30)).toBeLessThanOrEqual(3);
		expect(stepTrigger(trigger, 0.01, 30)).toBe(0);
	});

	it('climbs and scatters more and more, and is steady again after half a second', () => {
		const trigger = createTrigger();
		pull(trigger);
		hold(trigger, 0.3, 60);
		const [climb, spread] = [getClimb(trigger), getAimSpread(0, trigger.heat)];
		hold(trigger, 1.2, 60);
		expect(getClimb(trigger)).toBeGreaterThan(climb);
		expect(getAimSpread(0, trigger.heat)).toBeGreaterThan(spread);
		expect(getClimb(trigger)).toBeLessThanOrEqual(Tuning.game.smgClimb);

		letGo(trigger);
		hold(trigger, 0.55, 60);
		expect(getClimb(trigger)).toBe(0);
		expect(getAimSpread(0, trigger.heat)).toBe(Tuning.game.smgSpread);
	});

	it('scatters inside the circle', () => {
		for (let i = 0; i < 200; i++) {
			const {yaw, pitch} = scatter(0.05);
			expect(Math.hypot(yaw, pitch)).toBeLessThanOrEqual(0.05);
		}
	});
});

describe('what a round goes into', () => {
	const eye = {x: 0, y: 1.6, z: 0};

	it('goes past what is not in line, above and beside', () => {
		const ahead = {x: 10, z: 0};
		expect(aimsAtBody(eye, 0, 0.05, ahead, 0, 1)).toBe(true);
		expect(aimsAtBody(eye, 0.1, 0.05, ahead, 0, 1)).toBe(false);
		expect(aimsAtBody(eye, 0, -0.1, ahead, 0, 1)).toBe(false);
		expect(aimsAtBody(eye, 0, 0.3, ahead, 0, 1)).toBe(false);
		// the same slip matters less close by
		expect(aimsAtBody(eye, 0.1, 0.05, {x: 2, z: 0}, 0, 1)).toBe(true);
	});

	it('goes through the nearest two and no more', () => {
		const row = [{x: 9, z: 0}, {x: 3, z: 0}, {x: 6, z: 0}, {x: 60, z: 0}];
		expect(shootThrough(eye, row, 40, 2, () => true)).toEqual([row[1], row[2]]);
		expect(shootThrough(eye, row, 40, 9, one => one.x > 5)).toEqual([row[2], row[0]]);
	});

	it('fells one in less than a second up close, and hardly moves it', () => {
		const herd = [createDead(3, 0, 0)];
		const [dead] = herd;
		let blows = 0;

		while (herd.length) {
			strikeDead(herd, dead, 'smg', 0, 0, 1);
			blows++;
		}

		expect(blows).toBe(BlowsToFell.smg);
		expect((blows - 1) / Tuning.game.smgRate).toBeLessThan(1);
		expect(dead.x).toBeLessThan(4);

		const other = [createDead(3, 0, 0)];
		expect(strikeDead(other, other[0], 'smg', 0, 0, 1, true)).toBe(true);
	});
});

describe('the one gun of the first version', () => {
	it('replaces what an older game had in the hands, which goes home', () => {
		const arms: Arms = {knife: 1, worn_pistol: 1};
		const home: Arms = {knife: 1};
		const rounds: Rounds = {worn_pistol: 3};

		expect(holdOnlyGuns(arms, home, rounds, ['smg'])).toBe('smg');
		expect(arms).toEqual({knife: 0, worn_pistol: 0, smg: 1});
		expect(home).toEqual({knife: 2, worn_pistol: 1});
		expect(rounds.smg).toBe(30);

		rounds.smg = 7;
		holdOnlyGuns(arms, home, rounds, ['smg']);
		expect(rounds.smg).toBe(7);
		expect(home).toEqual({knife: 2, worn_pistol: 1});
	});

	it('changes nothing when switched off', () => {
		const arms: Arms = {knife: 1};
		expect(holdOnlyGuns(arms, {}, {}, null)).toBeUndefined();
		expect(arms).toEqual({knife: 1});
	});
});

describe('the MG3 (#842)', () => {
	it('is held beside the submachine gun, and the switch goes between them', () => {
		const rounds: {smg?: number; mg3?: number} = {};
		const arms: {smg?: number; mg3?: number} = {};

		expect(holdOnlyGuns(arms, {}, rounds, ['smg', 'mg3'])).toBe('smg');
		expect(rounds.mg3).toBe(Tuning.game.mg3Mag);
		expect(nextOnlyGun('smg', ['smg', 'mg3'])).toBe('mg3');
		expect(nextOnlyGun('mg3', ['smg', 'mg3'])).toBe('smg');
	});

	it('fires faster than the submachine gun and takes longer to load', () => {
		expect(Tuning.game.mg3Rate).toBeGreaterThan(Tuning.game.smgRate);
		expect(Tuning.game.mg3ReloadSeconds).toBeGreaterThan(Tuning.game.reloadSeconds);
	});
});
