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
