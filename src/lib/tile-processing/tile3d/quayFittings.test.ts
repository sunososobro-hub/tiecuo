import {BollardSpacing, FenderSpacing, getFittingPlaces} from "~/lib/tile-processing/tile3d/quayFittings";

// A straight quay along x, land to the north (z < 100), water to the south; its edge comes in pieces of 7 m
const edges = Array.from({length: 20}, (_, i) => ({a: [i * 7, 100] as [number, number], b: [i * 7 + 7, 100] as [number, number], isQuay: true}));
const coast = {getQuayEdges: (): typeof edges => edges, isWater: (_: number, z: number): boolean => z > 100};

describe('The edge of a quay', () => {
	const places = getFittingPlaces(coast, 600, 1);
	const of = (type: string): typeof places => places.filter(place => place.type === type);

	it('should have bollards and fenders at their spacing, across the pieces of the edge', () => {
		for (const [type, spacing] of [['bollard', BollardSpacing], ['tyreFender', FenderSpacing]] as [string, number][]) {
			const gaps = of(type).map(({at}) => at[0]).sort((a, b) => a - b).map((x, i, all) => x - all[i - 1]).slice(1);

			expect(Math.min(...gaps)).toBeGreaterThanOrEqual(spacing);
			expect(Math.max(...gaps)).toBeLessThan(spacing + 1.5);
		}
	});

	it('should stand the bollards on land, hang the fenders over the water, and face both to it', () => {
		expect(of('bollard').every(({at}) => at[1] < 100)).toBe(true);
		expect(of('tyreFender').every(({at, ground}) => at[1] > 100 && ground[1] < 100)).toBe(true);
		expect(places.every(({rotation}) => Math.abs(rotation) < 1e-9)).toBe(true);
	});

	it('should leave out a bollard where something is in the way', () => {
		expect(getFittingPlaces(coast, 600, 1, () => false).some(({type}) => type === 'bollard')).toBe(false);
	});
});
