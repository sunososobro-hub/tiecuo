import {Counties} from "./counties";
import {isInTaiwan} from "./home";
import MathUtils from "../math/MathUtils";
import {AgeBands, describeLife, readWho, Who} from "./who";

const who: Who = {seed: 42, sex: 'female', age: 'middle', county: '台南市'};

test('the same number is the same person', () => {
	expect(describeLife(who)).toEqual(describeLife({...who}));
	expect(describeLife({...who, seed: 43})).not.toEqual(describeLife(who));
});

test('every county and city has towns, all of them places one can live', () => {
	expect(Object.keys(Counties)).toHaveLength(22);

	for (const towns of Object.values(Counties)) {
		for (const [, lat, lon] of towns) {
			const {x, y} = MathUtils.degrees2meters(lat, lon);

			expect(isInTaiwan({x, z: y})).toBe(true);
		}
	}
});

test('the age is in the band that was picked, the town in the county', () => {
	const ranges = {young: [18, 29], middle: [30, 59], old: [60, 80]};

	for (let seed = 0; seed < 100; seed++) {
		for (const age of AgeBands) {
			const {years, town, name} = describeLife({...who, seed, age});

			expect(years).toBeGreaterThanOrEqual(ranges[age][0]);
			expect(years).toBeLessThanOrEqual(ranges[age][1]);
			expect(Counties[who.county]).toContainEqual(town);
			expect(name.length).toBe(3);
		}
	}
});

test('a damaged person is none', () => {
	expect(readWho(who)).toEqual(who);
	expect(readWho({...who, county: 'toString'})).toBe(null);
	expect(readWho({...who, seed: -1})).toBe(null);
	expect(readWho(undefined)).toBe(null);
});
