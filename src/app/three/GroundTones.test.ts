jest.mock('three/webgpu', () => jest.requireActual('three'), {virtual: true});
jest.mock('three/tsl', () => ({uniform: (value: unknown): unknown => ({value, setGroup(): unknown { return this; }})}), {virtual: true});

import MathUtils from "~/lib/math/MathUtils";
import getMapmoor from "~/lib/mapmoor";
import {readTones, ToneFacts, ToneSettings} from "~/lib/game/groundTones";
import GroundTones, {paintTones} from "./GroundTones";

const [Side, Step] = [64, 64];
const plain: ToneFacts = {getYearlyRain: () => null, getHarbourLight: () => ({light: 1, weight: 0})};
const on = readTones({on: true});

function paint(settings: ToneSettings, facts: ToneFacts, lat: number, lon: number, rows = 0, tiles: Parameters<typeof paintTones>[3] = []): Uint8Array {
	const {x, y} = MathUtils.degrees2meters(lat, lon);
	const steps = paintTones(settings, facts, {x: (Math.round(x / Step) - Side / 2 + rows) * Step, z: (Math.round(y / Step) - Side / 2) * Step}, tiles, 600);

	for (let step = steps.next(); ; step = steps.next()) {
		if (step.done) {
			return step.value as Uint8Array;
		}
	}
}

describe('the picture of the tones around the camera (#1395)', () => {
	it('is 1 exactly where nothing is said', () => {
		expect(paint(on, plain, 23.9, 121).every(value => value === 128)).toBe(true);
	});

	it('gives a place the same tone after the camera has gone on', () => {
		const region = {name: 'island', places: [[22.66, 121.49, 1]] as [number, number, number][], fade: 1, concrete: {light: 0.7}};
		const settings = readTones({on: true, regions: [region]});
		const [before, after] = [0, 8].map(rows => paint(settings, {...plain, getHarbourLight: getMapmoor().getHarbourLight}, 22.6594, 121.4727, rows));
		const row = Side * 4;

		expect(new Set(before).size).toBeGreaterThan(10);
		expect(Array.from(after.subarray(0, row * (Side - 8)))).toEqual(Array.from(before.subarray(row * 8)));
	});

	it('goes on from pixel to pixel without a line', () => {
		const {getYearlyRain, getHarbourLight} = getMapmoor();
		const data = paint(on, {getYearlyRain, getHarbourLight}, 24.283, 120.508);
		let most = 0;

		for (let i = 0; i < Side * (Side - 1) * 4; i++) {
			most = Math.max(most, Math.abs(data[i] - data[i + Side * 4]), i % (Side * 4) < (Side - 1) * 4 ? Math.abs(data[i] - data[i + 4]) : 0);
		}

		// of 128: two pictures of ground 64 m apart
		expect(most).toBeGreaterThan(3);
		expect(most).toBeLessThan(40);
	});

	it('is damper beside the sea of the tiles that are there', () => {
		const {x, y: z} = MathUtils.degrees2meters(24.283, 120.508);
		const data = paint(on, plain, 24.283, 120.508, 0, [{position: {x, z}, sea: new Uint8Array(512).fill(255)}]);
		const damp = (row: number, column: number): number => data[(row * Side + column) * 4 + 2];

		expect(damp(35, 35)).toBe(Math.round(128 * (1 + on.shore.add)));
		expect(damp(28, 35)).toBeGreaterThan(128);
		expect(damp(28, 35)).toBeLessThan(damp(31, 35));
		expect(damp(5, 5)).toBe(128);
	});

	it('leaves the shaders alone when it is off', () => {
		const tones = new GroundTones(null, readTones({on: false}));

		expect(tones.read('concrete', null)).toBeNull();
		expect(tones.ageWall('ditch', null, {at: null, pixel: null, facing: null})).toBeNull();
		expect(tones.getDamp(null, () => 1, null)).toEqual({place: {}, look: {}, light: 1});
		expect(() => tones.update({x: 0, z: 0}, {x: 0, y: 0}, 0)).not.toThrow();
	});
});
