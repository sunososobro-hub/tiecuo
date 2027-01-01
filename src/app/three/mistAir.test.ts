import {applyMistAir, DistanceMist, AirUniforms} from './mistAir';

const moment = (air = 1 / 7000, mist = 1 / 4000, beams = 1): AirUniforms => ({air: {value: air}, mist: {value: mist}, beams: {value: beams}});

test('none disables all haze (#704) and the beams in the air (#757)', () => {
	const sky = moment();
	applyMistAir(sky, '0', null, 0);
	expect(sky).toEqual(moment(0, 0, 0));
});

test('distance haze retains a small share of weather air, never local mist', () => {
	for (const scale of [0, 1, 2]) for (const near of [0, 1]) {
		const sky = moment(scale / 7000);
		applyMistAir(sky, DistanceMist, null, near);
		expect(sky).toEqual(moment(scale / 28000, 0));
	}
});

test('distance haze is seen on the next hill and leaves the mountain at the horizon', () => {
	const sky = {...moment(1 / 7500), reach: {value: 0}};
	applyMistAir(sky, DistanceMist, null, 1);
	const left = (meters: number): number => Math.exp(-sky.air.value * sky.reach.value * (1 - Math.exp(-(meters - 100) / sky.reach.value)));

	expect(left(1000)).toBeLessThan(0.87);
	expect(left(1000) - left(2500)).toBeGreaterThan(0.12);
	expect(left(2500) - left(5000)).toBeGreaterThan(0.06);
	expect(left(15000)).toBeGreaterThan(0.5);
	applyMistAir(sky, '1', 1 / 900, 1);
	expect(sky.reach.value).toBe(0);
});

test('old fog settings and unknown selection stay as before', () => {
	for (const [mode, haze] of [['1', 1 / 900], ['2', 1 / 380], ['3', 1 / 170]] as const) {
		for (const share of [0, 0.5, 1]) {
			const sky = moment();
			applyMistAir(sky, mode, haze, share);
			expect(sky.air.value).toBeCloseTo(1 / 7000 + (haze - 1 / 7000) * share, 12);
			expect(sky.mist.value).toBe(1 / 4000);
		}
	}
	const sky = moment();
	applyMistAir(sky, 'unknown', null, 1);
	expect(sky).toEqual(moment());
});
