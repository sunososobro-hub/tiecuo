import {
	AverageHouseholdSize,
	getHomeType,
	getHouseholds,
	NonHomeKinds,
	HouseholdSizeShares,
	LedgerBuilding
} from "./households";

const townhouse: LedgerBuilding = {id: 123456789, area: 80, levels: 3};

function sampleAverage(firstId: number, building: Partial<LedgerBuilding>): number {
	let households = 0;
	let people = 0;

	for (let i = 0; i < 5000; i++) {
		for (const household of getHouseholds({...townhouse, ...building, id: firstId + i})) {
			households++;
			people += household.residents.length;
		}
	}

	return people / households;
}

describe('households', () => {
	test('the same building always has the same people, whatever was asked before', () => {
		const first = getHouseholds(townhouse, 7);
		getHouseholds({id: 1, area: 900, levels: 12}, 7);

		expect(getHouseholds(townhouse, 7)).toEqual(first);
	});

	test('other buildings and other worlds have other people', () => {
		const sizes = (seed: number): string => Array.from({length: 50}, (_, i) =>
			getHouseholds({...townhouse, id: i + 1}, seed).map(h => h.residents.length).join()
		).join(';');

		expect(sizes(1)).not.toEqual(sizes(2));
		expect(new Set(sizes(1).split(';')).size).toBeGreaterThan(3);
	});

	test('everyone has a unique id, one household and one building', () => {
		const building = {id: 4000000001, area: 500, levels: 10};
		const households = getHouseholds(building);
		const ids = households.flatMap(h => h.residents.map(r => r.id));

		expect(new Set(ids).size).toBe(ids.length);

		for (const household of households) {
			expect(household.residents.every(r =>
				r.household === household.index && r.buildingId === building.id
			)).toBe(true);
		}
	});

	test('shares add up to the average', () => {
		expect(HouseholdSizeShares.reduce((a, b) => a + b)).toBeCloseTo(1);
		expect(HouseholdSizeShares.reduce((a, b, i) => a + b * (i + 1), 0)).toBeCloseTo(AverageHouseholdSize);
	});

	test('large samples average about 2.33 people per household', () => {
		for (const firstId of [1, 200000000, 4000000000]) {
			expect(Math.abs(sampleAverage(firstId, {}) - AverageHouseholdSize)).toBeLessThan(0.08);
		}

		expect(Math.abs(sampleAverage(1, {area: 400, levels: 5}) - AverageHouseholdSize)).toBeLessThan(0.05);
	});

	test('home types and household counts', () => {
		expect(getHomeType(townhouse)).toBe('townhouse');
		expect(getHomeType({id: 1, area: 400, levels: 5})).toBe('apartment');
		expect(getHomeType({id: 1, area: 600, levels: 14})).toBe('highrise');
		expect(getHouseholds({id: 1, area: 10, levels: 1})).toEqual([]);
		expect(getHouseholds({id: 1, area: 2000, levels: 1})).toEqual([]);
		expect([1, 2]).toContain(getHouseholds(townhouse).length);
		expect(getHouseholds({id: 1, area: 440, levels: 5}).length).toBe(16);
	});
});

test('a building whose use is not living has nobody in it', () => {
	const school = {id: 12, area: 400, levels: 4, noHome: true};

	expect(getHomeType(school)).toBe('none');
	expect(getHouseholds(school)).toEqual([]);
	expect(NonHomeKinds).toEqual(expect.arrayContaining(['school', 'factory', 'industrial']));
	expect(NonHomeKinds).not.toContain('residential');
});
