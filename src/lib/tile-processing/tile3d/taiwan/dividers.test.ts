import getDividers, {DividerRoad} from "~/lib/tile-processing/tile3d/taiwan/dividers";

// Points are [north, east]; traffic keeps right, so the carriageway going north is the eastern one
const road = (points: [number, number][], oneway = 1, roadClass = 'secondary'): DividerRoad =>
	({points, oneway, roadClass, halfWidth: 4.5});
const pair = [road([[10, 112], [210, 112]]), road([[210, 100], [10, 100]])];
const run = (roads: DividerRoad[]): ReturnType<typeof getDividers> => getDividers(roads, 600);

describe('dividers', () => {
	it('lie in the middle of two one-way carriageways, once', () => {
		const {fills, islands} = run(pair);

		const getEdges = (outlines: [number, number][][]): number[] => {
			const east = outlines.flat().map(point => point[1]);

			return [Math.min(...east), Math.max(...east)];
		};

		expect(islands).toHaveLength(1);
		expect(getEdges(islands)).toEqual([104.5, 107.5]);
		expect(getEdges(fills).map(v => Math.round(v * 10) / 10)).toEqual([104.2, 107.8]);
	});

	it('break off at a crossing road', () => {
		const {fills, islands} = run([...pair, road([[110, 50], [110, 160]], 0, 'residential')]);

		expect(islands).toHaveLength(2);
		expect(islands.every(line => line.every(([north]) => Math.abs(north - 110) >= 10.5))).toBe(true);
		// The asphalt goes on
		expect(fills.some(line => Math.min(...line.map(([north]) => north)) < 110 && Math.max(...line.map(([north]) => north)) >= 110)).toBe(true);
	});

	it('go round a bend in one piece', () => {
		const bend = [road([[10, 112], [110, 112], [210, 140]]), road([[210, 127.5], [110, 100], [10, 100]])];

		expect(run(bend).islands).toHaveLength(1);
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
