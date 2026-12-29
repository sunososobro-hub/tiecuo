import {Rules} from './infection';
import {createPounce, isPrey, paceOf, updatePounce} from './pounce';
import {applyTuning, Tuning} from './tuning';

afterEach(() => applyTuning());

const me = {x: 0, z: 0};

test('only one ahead, not too near and not too far, is run at', () => {
	expect(isPrey(me, 0, {x: 0, z: 10}, 1)).toBe(true);
	expect(isPrey(me, 0, {x: 0, z: -10}, 1)).toBe(false);
	expect(isPrey(me, 0, {x: 10, z: 0}, 1)).toBe(false);
	expect(isPrey(me, 0, {x: 0, z: 1}, 1)).toBe(false);
	expect(isPrey(me, 0, {x: 0, z: 30}, 1)).toBe(false);
});

test('the dash lasts about three seconds, is faster than the living, and then rests', () => {
	const one = createPounce();
	// running: 3.9 m/s with a share of 0.6
	expect(updatePounce(one, true, 3.9, Rules.playerShare, 0.1)).toBe(true);
	expect(3.9 / Rules.playerShare * paceOf(one, Rules.playerShare)).toBeGreaterThan(Rules.flee);

	let dashing = 0;
	let again = 0;

	for (let time = 0.1; time < 20 && !again; time += 0.1) {
		again = updatePounce(one, true, 3.9, Rules.playerShare, 0.1) ? time : 0;
		dashing += one.left > 0 && !again ? 0.1 : 0;
	}

	expect(dashing).toBeCloseTo(Tuning.chase.pounceSeconds, 0);
	expect(again).toBeCloseTo(Tuning.chase.pounceSeconds + Tuning.chase.pounceRest, 0);
});

test('a walk turns into as fast a dash; standing still or with nobody ahead there is none', () => {
	const walk = createPounce();
	updatePounce(walk, true, 1.2, 0.6, 0.1);
	expect(1.2 * walk.share / 0.6).toBeCloseTo(Tuning.chase.pounceSpeed);

	expect(updatePounce(createPounce(), true, 0, 0.6, 0.1)).toBe(false);
	expect(updatePounce(createPounce(), false, 3, 0.6, 0.1)).toBe(false);
	expect(paceOf(createPounce(), 0.6)).toBe(0.6);
});
