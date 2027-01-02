import {blocksOnRoof, ClimbWorld, createClimber, findDrop, findWall, getRoofFloor, letDown, Person, stepClimb, vaultThrough} from "./climb";
import {findHouseWindow} from "../../app/world/interiors/windows";
import planHouse, {addGap, createSides, Point} from "../../app/world/interiors/housePlan";

// a house from x = 2 to 12, seven metres high; a taller one behind it
const world: ClimbWorld = {
	scale: 1,
	ground: () => 0,
	roof: (x, z) => Math.abs(z) > 5 ? null : x >= 2 && x <= 12 ? 7 : x > 12 && x <= 20 ? 14 : null
};
const east = (x: number, feet: number = 0): Person => ({x, z: 0, feet, yaw: 0});

test('holding climbs the wall and ends on the roof; letting go hangs on', () => {
	const climber = createClimber();
	let at = east(1.2);

	expect(findWall(at, world).top.feet).toBe(7);

	const base = stepClimb(climber, at, true, world, 0.1);
	// hugging the wall, not inside it
	expect(base.x).toBeGreaterThan(1.4);
	expect(base.x).toBeLessThan(2);
	at = {...at, ...base};
	at = {...at, ...stepClimb(climber, at, true, world, 1)};
	expect(at.feet).toBeCloseTo(3.2);
	expect(stepClimb(climber, at, false, world, 1).feet).toBeCloseTo(3.2);

	for (let i = 0; i < 30 && climber.mode === 'wall'; i++) {
		at = {...at, ...stepClimb(climber, at, true, world, 0.1)};
		// never higher than the roof: no flying
		expect(at.feet).toBeLessThanOrEqual(7);
	}

	expect(climber.mode).toBe('roof');
	expect(at.x).toBeGreaterThan(2);
	expect(getRoofFloor(climber, at.x, 0, at.feet, world)).toBe(7);
	// the taller house is a wall, until climbed
	expect(blocksOnRoof(climber, 13, 0, 7, world)).toBe(true);
});

test('comes down from a wall and over the edge of a roof', () => {
	const climber = createClimber();
	let at = east(1.2);
	at = {...at, ...stepClimb(climber, at, true, world, 0.1)};
	at = {...at, ...stepClimb(climber, at, true, world, 1)};
	letDown(climber);

	for (let i = 0; i < 20 && climber.mode === 'down'; i++) {
		at = {...at, ...stepClimb(climber, at, false, world, 0.1)};
	}

	expect([climber.mode, at.feet]).toEqual(['foot', 0]);

	climber.mode = 'roof';
	at = {x: 3, z: 0, feet: 7, yaw: Math.PI};
	expect(findDrop(at, world)).toMatchObject({feet: 0});
	at = {...at, ...stepClimb(climber, at, true, world, 0.1)};
	expect([climber.mode, at.feet]).toEqual(['down', 7]);
	expect(at.x).toBeLessThan(2);
});

test('nothing to climb in the open or under a roof', () => {
	expect(findWall(east(-5), world)).toBeNull();
	expect(findWall(east(4), world)).toBeNull();
});

test('from an arcade, facing the shop, up the front; not from a room', () => {
	const under = {...world, isClear: (): boolean => true};
	const wall = findWall(east(3), under);

	expect(wall.base.x).toBeLessThan(2);
	expect(wall.top.feet).toBe(7);
	expect(findWall(east(3), {...world, isClear: (): boolean => false})).toBeNull();
	// a room with its door open: nothing between it and the sky, and still no way up from in it
	expect(findWall(east(3), {...under, isInRoom: (): boolean => true})).toBeNull();
});

test('a window is gone through both ways, a door is not', () => {
	const corners: Point[] = [[0, 0], [4, 0], [4, 8], [0, 8]];
	const sides = createSides(corners, 0);
	addGap(sides, [1, 0], [2.2, 0], 1, 2.4, 'window');
	addGap(sides, [2.6, 0], [3.6, 0], 0, 2.2, 'gap');
	const house = planHouse({
		floors: [{sides, floorHeight: 0, ceilingHeight: 3}], unit: 1, seed: 1, door: {x: 3.1, z: 0, inX: 0, inZ: 1}
	});
	const way = findHouseWindow(house, 1.6, -0.8, 0).window;

	expect(way.isWayOut).toBe(false);
	expect(way.to.z).toBeGreaterThan(0.5);
	expect(findHouseWindow(house, way.to.x, way.to.z, 0).window.to.z).toBeLessThan(0);
	// at the door, and far off
	expect(findHouseWindow(house, 3.1, -0.8, 0)).toBeNull();
	expect(findHouseWindow(house, 1.6, -6, 0)).toBeNull();

	const climber = createClimber();
	vaultThrough(climber, {x: 1.6, z: -0.8, feet: 0}, way);
	let at = {x: 1.6, z: -0.8, feet: 0, yaw: Math.PI / 2};

	for (let i = 0; i < 20 && climber.mode === 'vault'; i++) {
		at = {...at, ...stepClimb(climber, at, false, world, 0.1)};
	}

	expect(at.z).toBeCloseTo(way.to.z);
});

test('a garden wall is not climbed to stand on, from the side or from its end (#827)', () => {
	const wall: ClimbWorld = {scale: 1, ground: () => 0, roof: (x, z) => x >= 2 && x <= 2.3 && Math.abs(z) < 5 ? 2 : null};

	expect(findWall(east(1.2), wall)).toBeNull();
	expect(findWall({x: 2.1, z: -5.8, feet: 0, yaw: Math.PI / 2}, wall)).toBeNull();
});
