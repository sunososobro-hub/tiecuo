import {Counties} from "./counties";
import {isInTaiwan} from "./home";
import MathUtils from "../math/MathUtils";
import {AgeBands, describeLife, readWho, rollPlayer, Who} from "./who";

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

test('the family fits the person, and everybody in it is grown up', () => {
	let alone = 0;
	const transports = new Set<string>();

	for (let seed = 0; seed < 600; seed++) {
		const person: Who = {...who, seed, age: AgeBands[seed % 3], sex: seed % 2 ? 'male' : 'female'};
		const {name, years, family, transport} = describeLife(person);
		transports.add(transport);
		alone += family.length === 0 ? 1 : 0;
		expect(family.length).toBeLessThanOrEqual(3);

		for (const one of family) {
			expect(one.years).toBeGreaterThanOrEqual(18);
			expect(one.years).toBeLessThanOrEqual(85);
			expect(one.name.length).toBe(3);

			if (one.relation === '爸爸' || one.relation === '媽媽') {
				expect(one.years - years).toBeGreaterThanOrEqual(18);
			}

			if (one.relation === '兒子' || one.relation === '女兒') {
				expect(years - one.years).toBeGreaterThanOrEqual(18);
			}

			if (one.relation === '爸爸' || (person.sex === 'male' && (one.relation === '兒子' || one.relation === '女兒'))) {
				expect(one.name[0]).toBe(name[0]);
			}
		}

		// a husband and the children have one name
		const husband = family.find(one => one.relation === '先生');

		for (const one of family.filter(it => husband && (it.relation === '兒子' || it.relation === '女兒'))) {
			expect(one.name[0]).toBe(husband.name[0]);
		}
	}

	expect(alone).toBeGreaterThan(100);
	expect(alone).toBeLessThan(260);
	expect(Array.from(transports).sort()).toEqual(['car', 'none', 'scooter']);
});

describe('the one person of the first version (#499)', () => {
	test('only the colours differ; alone and without a vehicle', () => {
		const a = rollPlayer(() => 0);
		const b = rollPlayer(() => 0.99);

		expect({...a, gear: null}).toEqual({...b, gear: null});
		expect(a.gear).not.toEqual(b.gear);
		expect(describeLife(a)).toMatchObject({family: [], transport: 'none', name: describeLife(b).name});
	});

	test('the colours are kept with the game, damaged ones are left out', () => {
		const who = rollPlayer(() => 0.5);

		expect(readWho(JSON.parse(JSON.stringify(who)))).toEqual(who);
		expect(readWho({...who, gear: {helmet: 99, coat: 0, boots: 0}}).gear).toBeUndefined();
	});
});
