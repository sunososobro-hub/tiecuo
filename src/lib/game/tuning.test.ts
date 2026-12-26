import {readFileSync} from 'fs';
import {applyTuning, Tuning} from './tuning';
import {DAY, EVENTS} from '../../street/story';

afterEach(() => applyTuning());

test('a sensible number is taken, anything else is the usual one', () => {
	applyTuning({game: {shambleSpeed: 2, sightDay: '30', sightNight: -1, startMeals: 1.5}, light: null});

	expect(Tuning.game).toMatchObject({shambleSpeed: 2, sightDay: 14, sightNight: 7, startMeals: 2});
	expect(Tuning.light.windowGlow).toBe(1.5);

	applyTuning('nonsense');
	expect(Tuning.game.shambleSpeed).toBe(0.75);
});

test('what happens when the first day ends moves with the length of the day', () => {
	applyTuning({game: {daySeconds: 600}});
	expect(DAY).toBe(600);
	expect(EVENTS.map(e => e.at).slice(-3)).toEqual([600, 606, 614]);

	applyTuning();
	expect(EVENTS.map(e => e.at).slice(-3)).toEqual([240, 246, 254]);
});

test('docs/tuning.md tells every number with its usual value', () => {
	const docs = readFileSync('docs/tuning.md', 'utf8');

	for (const values of Object.values(Tuning)) {
		for (const [name, value] of Object.entries(values)) {
			expect(docs).toContain(`| \`${name}\` |`);
			expect(docs.split('\n').find(line => line.startsWith(`| \`${name}\` |`)).split('|')[3].trim()).toBe(String(value));
		}
	}
});
