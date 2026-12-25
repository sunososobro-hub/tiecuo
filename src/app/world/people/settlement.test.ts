import Settlement, {SettlementTile} from "./Settlement";
import Crowd from "./Crowd";

// one tile with one 10 x 10 building at its corner
const tile: SettlementTile = {
	position: {x: 0, z: 0},
	extrudedMesh: {positions: new Float32Array([0, 0, 0, 10, 0, 0, 10, 0, 10])},
	buildingOffsetMap: new Map([[1, [0, 3]]]),
	instanceBuffers: new Map()
};
const town = new Settlement(() => [tile], 600, 20);

test('people are allowed only near a building', () => {
	expect(town.allows(25, 5)).toBe(true);
	expect(town.allows(60, 60)).toBe(false);
	expect(town.count(5, 5, 45)).toBe(1);
});

test('the crowd never walks into open country, and a lone house has few people', () => {
	const crowd = new Crowd(4, Math.random, town);

	for (let i = 0; i < 2000; i++) {
		crowd.update(5, 5, 1, 0.1);

		for (const walker of crowd.walkers.filter(w => !w.hidden)) {
			expect(town.allows(walker.x, walker.z)).toBe(true);
		}
	}

	const shown = crowd.walkers.filter(w => !w.hidden).length;
	expect(shown).toBeGreaterThan(0);
	expect(shown).toBeLessThanOrEqual(2);
});

test('nobody where there is no building', () => {
	const crowd = new Crowd(4, Math.random, town);
	crowd.update(400, 400, 1, 0.1);

	expect(crowd.walkers.every(w => w.hidden)).toBe(true);
});
