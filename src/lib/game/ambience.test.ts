import {AmbienceGap, createAmbience, InlandSounds, SeaSounds} from "./ambience";

const run = (isBySea: boolean): {name: string; at: number}[] => {
	let seed = 1;
	const next = createAmbience(() => (seed = seed * 48271 % 2147483647) / 2147483647);
	const heard: {name: string; at: number}[] = [];

	for (let at = 0; at < 3600; at++) {
		const name = next(1, isBySea);

		if (name) {
			heard.push({name, at});
		}
	}

	return heard;
};

it('is sparse and never the same twice in a row', () => {
	const heard = run(true);

	heard.slice(1).forEach(({name, at}, i) => {
		expect(at - heard[i].at).toBeGreaterThanOrEqual(AmbienceGap[0]);
		expect(name).not.toBe(heard[i].name);
	});
});

it('has the sea only by the sea', () => {
	expect(run(false).filter(({name}) => !InlandSounds.includes(name))).toEqual([]);
	expect(run(true).some(({name}) => SeaSounds.includes(name))).toBe(true);
});
