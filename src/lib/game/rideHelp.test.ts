import {applyRideHelp, getHelp, getHint, getSign, getUsualLevel, readLevel, RideHelp} from './rideHelp';
import * as config from '~/resources/config.json';

beforeEach(() => applyRideHelp());

const bend = {distance: 30, way: 1 as const, speed: 12, turn: 1};

test('which help is on without a choice: easy to ride about and on a phone, only the signs for a race on a computer', () => {
	expect(getUsualLevel('relax', false)).toBe('easy');
	expect(getUsualLevel('race', false)).toBe('standard');
	expect(getUsualLevel('race', true)).toBe('easy');
	expect(getUsualLevel('zombie', false)).toBe('easy');
});

test('config.json says the same, and nonsense in it changes nothing', () => {
	const usual = JSON.stringify(RideHelp);

	applyRideHelp(config.rideHelp);
	expect(JSON.stringify(RideHelp)).toBe(usual);
	applyRideHelp({hold: -3, start: {race: 'fast'}, signBelow: 'x'});
	expect(JSON.stringify(RideHelp)).toBe(usual);
	applyRideHelp({hold: 4, start: {race: 'hard'}, kinds: ['moto', 'car', 'boat']});
	expect(RideHelp).toMatchObject({hold: 4, start: {race: 'hard', relax: 'easy'}, kinds: ['moto', 'car']});
});

test('only the easy one touches the throttle and the bars, and keeps well below what the tyres hold', () => {
	expect(getHelp('easy')).toEqual({slow: {hold: 5, brake: 4}, follow: 1});
	expect(getHelp('standard')).toBeNull();
	expect(getHelp('hard')).toBeNull();
	expect(config.rideHelp.hold).toBeLessThan(config.tuning.moto.grip * 0.6);
	// the sign does not turn red for who is slowed down
	expect(config.rideHelp.hold).toBeLessThan(config.rideHelp.signHold);
});

test('the sign: way and speed in fives, red for who is faster, none for the hard one', () => {
	expect(getSign('standard', bend, 11, null)).toEqual({way: 1, isHairpin: false, speed: 45, isFast: false});
	expect(getSign('standard', bend, 13.2, null)).toMatchObject({speed: 45, isFast: true});
	expect(getSign('easy', {...bend, way: -1, turn: 3}, 10, null)).toMatchObject({way: -1, isHairpin: true});
	expect(getSign('hard', bend, 20, null)).toBeNull();
	expect(getSign('standard', null, 20, null)).toBeNull();
});

test('it comes up in time for how fast one goes, and the number does not tremble', () => {
	expect(getSign('standard', {...bend, distance: 90}, 15, null)).toBeNull();
	expect(getSign('standard', {...bend, distance: 90}, 25, null)).not.toBeNull();
	expect(getSign('standard', {...bend, distance: 20}, 0, null)).not.toBeNull();

	const first = getSign('standard', {...bend, speed: 45.1 / 3.6}, 10, null);

	expect(first.speed).toBe(45);
	expect(getSign('standard', {...bend, speed: 42 / 3.6}, 10, first).speed).toBe(45);
	expect(getSign('standard', {...bend, speed: 37 / 3.6}, 10, first).speed).toBe(35);
	expect(getSign('standard', {...bend, speed: 42 / 3.6, way: -1}, 10, first).speed).toBe(40);
});

test('what is kept is one of the three or nothing', () => {
	expect(readLevel('hard')).toBe('hard');
	expect(readLevel('off')).toBeNull();
	expect(readLevel(null)).toBeNull();
});

test('whoever is slowed down by the easy help never sees it red', () => {
	for (let radius = 8; radius < 130; radius++) {
		const [slowed, advised] = [RideHelp.hold, RideHelp.signHold].map(hold => Math.sqrt(hold * radius));

		expect(getSign('easy', {...bend, distance: 10, speed: advised}, slowed, null).isFast).toBe(false);
	}
});

test('the note says that it is on and how to put it off and on again (#1554)', () => {
	applyRideHelp(config.rideHelp);
	expect(getHint('easy', false, 600, false, 'I')).toEqual({text: '彎道降速輔助開啟中', how: '按 I 關閉'});
	expect(getHint('standard', false, 0, false, 'I')).toBeNull();
	expect(getHint('hard', false, 0, true, 'I')).toBeNull();
	expect(getHint('standard', true, 1, true, 'I').how).toBe('點這裡開回來');
	expect(getHint('standard', true, RideHelp.hint.afterSeconds, true, 'I')).toBeNull();
	expect(getHint('easy', true, 600, false, 'I').how).toBe('按 I 關閉');

	applyRideHelp({hint: {on: 1, onSeconds: 3, afterSeconds: -1}});
	expect(RideHelp.hint).toMatchObject({on: '彎道降速輔助開啟中', onSeconds: 3, afterSeconds: 6});
	expect(getHint('easy', false, 3, false, 'I')).toBeNull();
	expect(getHint('easy', true, 5, false, 'I')).not.toBeNull();
	applyRideHelp(config.rideHelp);
});
