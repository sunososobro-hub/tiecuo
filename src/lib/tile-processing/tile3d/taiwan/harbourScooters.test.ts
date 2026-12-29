import getHarbourScooters, {HarbourSurroundings} from "~/lib/tile-processing/tile3d/taiwan/harbourScooters";

const square = (x: number, z: number, size: number): [number, number][] =>
	[[x, z], [x + size, z], [x + size, z + size], [x, z + size], [x, z]];
const street: HarbourSurroundings = {
	roads: [{points: [[0, 100], [600, 100]], halfWidth: 3, roadClass: 'residential'}],
	harbours: [square(0, 120, 600)], water: [], walls: [], taken: [], size: 600
};

describe('scooters of a harbour', () => {
	it('stand in rows off the road, across the kerb', () => {
		const scooters = getHarbourScooters(street);

		expect(scooters.length).toBeGreaterThan(50);
		expect(scooters.some(s => s.isShared)).toBe(true);
		expect(scooters.every(s => Math.abs(Math.abs(s.z - 100) - 4.1) < 1e-6)).toBe(true);
	});

	it('stand only near a harbour', () => {
		expect(getHarbourScooters({...street, harbours: [square(0, 300, 100)]})).toEqual([]);
		expect(getHarbourScooters({...street, harbours: []})).toEqual([]);
	});

	it('keep out of water and houses', () => {
		const wet = getHarbourScooters({...street, water: [square(0, 103, 600)]});
		const built = getHarbourScooters({...street, walls: [square(0, 103, 600)]});

		expect([...wet, ...built].every(s => s.z < 100)).toBe(true);
	});

	it('leave what already stands', () => {
		const first = getHarbourScooters(street);

		expect(getHarbourScooters({...street, taken: first}).every(s =>
			first.every(o => Math.hypot(o.x - s.x, o.z - s.z) >= 0.79))).toBe(true);
	});
});
