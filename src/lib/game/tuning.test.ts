import {readFileSync} from 'fs';
import {applyMaterials, applyTuning, LightKeys, Materials, Tuning} from './tuning';
import {DAY, EVENTS} from '../../street/story';

afterEach(() => {
	applyTuning();
	applyMaterials();
});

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

test('a row of the light table has only the colours that were given', () => {
	applyTuning({light: {keys: [{el: 45, sun: [1, 2, 3], horizon: 'red', fill: [1, 2]}]}});
	// `toStrictEqual`: a colour that is `undefined` would wipe out partmoor's (#448)
	expect(LightKeys).toStrictEqual([{el: 45, sun: [1, 2, 3]}]);

	applyTuning({light: {keys: [{el: 8, sky: [1, 1, 1]}, {el: 2, sky: [1, 1, 1], zenith: [2, 2, 2]}, {el: 20}, {el: 200, sun: [1, 1, 1]}, null]}});
	expect(LightKeys).toStrictEqual([{el: 8, zenith: [1, 1, 1]}, {el: 2, zenith: [2, 2, 2]}]);

	applyTuning();
	expect(LightKeys).toEqual([]);
});

test('a material stays as it is unless its multiplier is a sensible number', () => {
	applyMaterials({road: {roughness: 0.5, normal: '2'}, car: {metalness: 4, roughness: -1}, water: null, paint: {metalness: 2}});

	expect(Materials.road).toEqual({roughness: 0.5, normal: 1});
	expect(Materials.car).toEqual({roughness: 1, metalness: 1, normal: 1});
	expect(Materials.water).toEqual({roughness: 1, normal: 1});
	expect(Materials.paint).toEqual({roughness: 1});

	applyMaterials('nonsense');
	expect(Materials.road.roughness).toBe(1);
});

test('a motorway has no repairs, cracks or crumbled edges, other roads are as they were (#1443)', () => {
	const {materials} = JSON.parse(readFileSync('src/resources/config.json', 'utf8'));

	// with the numbers in the code and with those of the game
	for (const raw of [undefined, materials]) {
		applyMaterials(raw);

		expect(Materials.motorwayWear).toMatchObject({seam: 0, oil: 0, repair: 0, crack: 0, edge: 0});
		expect(Materials.motorwayWear.track).toBeGreaterThan(0);
		expect(Object.keys(Materials.motorwayWear)).toEqual(Object.keys(Materials.roadWear));
		expect(new Set(Object.values(Materials.roadWear))).toEqual(new Set([1]));
	}

	applyMaterials();
});

test('docs/tuning.md tells every material and its multipliers', () => {
	const lines = readFileSync('docs/tuning.md', 'utf8').split('\n');

	for (const [group, values] of Object.entries(Materials)) {
		const line = lines.find(l => l.startsWith(`| \`${group}\` |`));

		expect(line?.split('|')[3].trim()).toBe(Object.keys(values).map(name => `\`${name}\``).join(' '));
	}
});
