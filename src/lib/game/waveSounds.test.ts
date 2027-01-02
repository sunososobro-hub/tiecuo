import {createWaveSounds, WaveHit} from "~/lib/game/waveSounds";
import {SeaConfig} from "~/lib/scenery/seaState";

const rules = SeaConfig.surf.sound;
const ear = {x: 0, z: 0};
const hit = (on: WaveHit['on'], loud = 0.9, x = 5, z = 0): WaveHit => ({x, z, loud, on});

test('each kind of shore has its own sound, and a small wave on a beach only runs up', () => {
	const play = (one: WaveHit): string => createWaveSounds(rules)(0.1, [one], ear)?.name;

	expect(play(hit('wall'))).toBe('sea_hit_seawall');
	expect(play(hit('armour'))).toBe('sea_burst_tetrapods');
	expect(play(hit('rock'))).toBe('sea_hit_cliff');
	expect(play(hit('beach'))).toBe('beach_wave_curl');
	expect(play(hit('beach', rules.breaks - 0.05))).toBe('beach_surf_rush');
	expect(play(hit('beach', rules.least / 2))).toBeUndefined();
});

test('of many at once the nearest loud one is heard, and only that', () => {
	const sounds = createWaveSounds(rules);

	expect(sounds(0.1, [hit('beach', 0.9, 60), hit('wall', 0.8, 4), hit('beach', 0.3, 2)], ear)).toMatchObject({name: 'sea_hit_seawall', x: 4});
});

test('one wave is heard once, though it strikes on and on along a wall, and waves without end are no noise', () => {
	const sounds = createWaveSounds(rules);
	const times: number[] = [];

	for (let time = 0; time < 30; time += 0.1) {
		if (sounds(0.1, [hit('wall', 0.9, time % 3)], ear)) {
			times.push(time);
		}
	}

	expect(times.length).toBeGreaterThan(5);
	expect(Math.min(...times.slice(1).map((time, i) => time - times[i]))).toBeGreaterThan(rules.same.seconds - 0.2);

	// all over the shore
	const other = createWaveSounds(rules);
	let count = 0;

	for (let i = 0; i < 300; i++) {
		count += +(other(0.1, [hit('wall', 0.9, i * 40 % 400)], ear) !== null);
	}

	expect(count).toBeLessThanOrEqual(30 / rules.gap + 1);
});

test('the water runs back after a while, quieter, and not when the next wave is there', () => {
	const sounds = createWaveSounds(rules);

	sounds(0.1, [hit('beach')], ear);
	expect(sounds(rules.back.after - 0.1, [], ear)).toBeNull();
	expect(sounds(0.2, [], ear)).toMatchObject({name: 'beach_backwash', loud: 0.9 * rules.back.loud});
	expect(sounds(5, [], ear)).toBeNull();

	sounds(0.1, [hit('beach')], ear);
	expect(sounds(3, [hit('rock', 0.9, 90)], ear).name).toBe('sea_hit_cliff');
	expect(sounds(3, [], ear).name).toBe('sea_drain_rocks');
});
