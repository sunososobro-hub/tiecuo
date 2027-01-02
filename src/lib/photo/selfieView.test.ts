import {getSelfieAim, SelfieAsk} from './selfieView';
import {PhotoConfig} from './settings';
import type {Aim, View} from '~/app/photo/lens';

const view: View = {eye: {x: 100, y: 21.6, z: 50}, yaw: 0.4, pitch: 0.1, camera: {x: 97, y: 22, z: 49}, isSeated: false, aspect: 0.5, seconds: 0.016};
const ask: SelfieAsk = {turn: {yaw: 0, pitch: 0}, level: 0.1, distance: 0, fov: 55, feet: 20, scale: 1, room: (_x, _z, distance) => distance, ground: () => 20};
const aimAt = (changes: Partial<SelfieAsk> = {}, other: Partial<View> = {}): Aim => getSelfieAim({...view, ...other}, {...ask, ...changes}, PhotoConfig.selfie);

test('behind the person is what they had behind them', () => {
	const aim = aimAt();

	expect([aim.x, aim.y, aim.z, aim.distance]).toEqual([100, 21.6, 50, 0]);
	expect(Math.cos(aim.yaw - view.yaw)).toBeCloseTo(-1);
	expect(aim.pitch).toBeCloseTo(0);
});

test('in the train it is the window', () => {
	expect(aimAt({distance: 2.4}, {isSeated: true})).toMatchObject({yaw: 0.4, x: 100, distance: 0});
});

test('the phone turned to the right brings in what was on the right; upwards the sky', () => {
	expect(aimAt({turn: {yaw: 0.3, pitch: 0}}).yaw - aimAt().yaw).toBeCloseTo(0.3);
	expect(aimAt({turn: {yaw: 0, pitch: 0.2}}).pitch).toBeCloseTo(-0.2);
});

test('with the figure of the game: in front of it, looking back, and it stands left in the picture', () => {
	const aim = aimAt({distance: 2.4});
	const [dx, dz] = [100 - aim.x, 50 - aim.z];
	const ahead = dx * Math.cos(aim.yaw) + dz * Math.sin(aim.yaw);
	const right = -dx * Math.sin(aim.yaw) + dz * Math.cos(aim.yaw);

	expect(ahead).toBeCloseTo(2.4);
	expect(0.5 + right / (2 * ahead * Math.tan(55 * Math.PI / 360) * view.aspect)).toBeCloseTo(PhotoConfig.selfie.figure);
	expect(aim.y).toBeCloseTo(21.35);
	expect(aim.pitch).toBeGreaterThan(0);
	// a wall, a bank, and the meters of the map
	expect(aimAt({distance: 2.4, room: () => 1}).distance).toBe(1);
	expect(aimAt({distance: 2.4, ground: () => 23}).y).toBeCloseTo(23.4);
	const wide = aimAt({distance: 2.4, scale: 2});
	expect(Math.hypot(wide.x - 100, wide.z - 50)).toBeCloseTo(2 * Math.hypot(dx, dz));
});
