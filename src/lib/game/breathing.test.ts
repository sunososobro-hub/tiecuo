import {grabSounds, soundFiles} from "../../street/sounds";
import {Breath, createBreathing, getBreathLoudness, Strain} from "./breathing";

const calm: Strain = {chased: false, hurt: false, tired: false, low: false};

function run(breathing: ReturnType<typeof createBreathing>, seconds: number, speed = 0, strain = calm): Breath[] {
	const breaths: Breath[] = [];

	for (let t = 0; t < seconds; t += .1) {
		const breath = breathing.update(.1, speed, strain);

		if (breath) {
			breaths.push(breath);
		}
	}

	return breaths;
}

it('breathes faster and louder when running, chased or hurt, and calms down again', () => {
	const rest = run(createBreathing(), 30);

	for (const [speed, strain] of [[1, calm], [0, {...calm, chased: true}], [0, {...calm, hurt: true}]] as [number, Strain][]) {
		const breaths = run(createBreathing(), 30, speed, strain);

		expect(breaths.length).toBeGreaterThan(rest.length);
		expect(breaths[breaths.length - 1].volume).toBeGreaterThan(rest[rest.length - 1].volume);
	}

	const breathing = createBreathing();
	run(breathing, 10, 1);
	run(breathing, 20);

	expect(run(breathing, 10).pop().volume).toBeCloseTo(rest[0].volume);
});

it('is clearly quieter with the camera behind the shoulder than through the eyes', () => {
	expect(getBreathLoudness(0)).toBe(1);
	expect(getBreathLoudness(1)).toBeLessThan(.5);
});

it('breathes hardest with little health left, and has a sound for being taken hold of (#556)', () => {
	const hurt = run(createBreathing(), 30, 0, {...calm, hurt: true});
	const low = run(createBreathing(), 30, 0, {...calm, hurt: true, low: true});

	expect(low.length).toBeGreaterThan(hurt.length);
	expect(low[low.length - 1].volume).toBeGreaterThan(hurt[hurt.length - 1].volume);

	const {fight, cue} = grabSounds();
	expect(Object.keys(soundFiles())).toEqual(expect.arrayContaining([`fight_${fight}`, cue, 'mask_breath']));
});
