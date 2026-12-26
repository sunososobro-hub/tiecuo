import getDividers, {DividerRoad} from "~/lib/tile-processing/tile3d/taiwan/dividers";

// Points are [north, east]; traffic keeps right, so the carriageway going north is the eastern one
const road = (points: [number, number][], oneway = 1, roadClass = 'secondary'): DividerRoad =>
	({points, oneway, roadClass, halfWidth: 4.5});
const pair = [road([[10, 112], [210, 112]]), road([[210, 100], [10, 100]])];
const run = (roads: DividerRoad[]): ReturnType<typeof getDividers> => getDividers(roads, 600);

describe('dividers', () => {
	it('lie in the middle of two one-way carriageways, once', () => {
		const {fills, islands} = run(pair);

		expect(fills).toHaveLength(1);
		expect(islands[0].line.every(([, east]) => Math.abs(east - 106) < 1e-6)).toBe(true);
		expect(islands[0].width).toBeCloseTo(3);
		expect(fills[0].width).toBeCloseTo(3.6);
	});

	it('break off at a crossing road', () => {
		const {islands} = run([...pair, road([[110, 50], [110, 160]], 0, 'residential')]);

		expect(islands).toHaveLength(2);
		expect(islands.every(({line}) => line.every(([north]) => Math.abs(north - 110) >= 10.5))).toBe(true);
	});

	it('go on past a street that ends at the carriageway beside them', () => {
		expect(run([...pair, road([[110, 112], [110, 160]], 0, 'residential')]).islands).toHaveLength(1);
	});

	it('are not made on a two-way road, between one-way streets far apart, or the wrong way round', () => {
		expect(run([road([[10, 100], [210, 100]], 0)]).islands).toHaveLength(0);
		expect(run([road([[10, 140], [210, 140]]), pair[1]]).islands).toHaveLength(0);
		// Traffic on the left of each other: two one-way streets, not one road
		expect(run([road([[10, 100], [210, 100]]), road([[210, 112], [10, 112]])]).islands).toHaveLength(0);
	});
});
