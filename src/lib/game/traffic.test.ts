import {createLane, drive, isOnRoad, packRoads, place, RoadLine, unpackRoads} from './traffic';

const road: RoadLine = {points: [[0, 0], [100, 0], [100, 100]], half: 4, oneway: false};

test('roads come through the flat numbers, moved to where their tile is', () => {
	expect(unpackRoads(packRoads([road, {...road, oneway: true}]), 10, 20)).toEqual([
		{points: [[10, 20], [110, 20], [110, 120]], half: 4, oneway: false},
		{points: [[10, 20], [110, 20], [110, 120]], half: 4, oneway: true}
	]);
});

test('on the carriageway or beside it', () => {
	expect(isOnRoad([road], 50, 3)).toBe(true);
	expect(isOnRoad([road], 50, 5)).toBe(false);
});

test('traffic keeps to the right, both ways', () => {
	const lane = createLane(road, 1);
	// heading east (+x), the right is south (+z)
	expect(place(lane, {...lane.vehicles[0], s: 50, forward: true}, 1, false).z).toBeCloseTo(2);
	expect(place(lane, {...lane.vehicles[0], s: 150, forward: false}, 1, false).z).toBeCloseTo(-2);
});

test('the same road has the same vehicles, and they wait for a person before them', () => {
	expect(createLane(road, 1)).toEqual(createLane(road, 1));
	const lane = createLane(road, 1);
	lane.vehicles = [{...lane.vehicles[0], s: 10, forward: true}];
	drive(lane, 1, 1, {x: 14, z: 2});
	expect(lane.vehicles[0].s).toBe(10);
	drive(lane, 1, 1, null);
	expect(lane.vehicles[0].s).toBeGreaterThan(10);
});
