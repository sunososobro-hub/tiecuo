import {describe, expect, it, jest} from "@jest/globals";

// Only for hipped roofs, and Jest cannot load it
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {}}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import MathUtils from "~/lib/math/MathUtils";
import {isOnFloor} from "./openBuilding";
import {Door, getShutterPose} from "./doors";
import {BodyRadius, buildTown, Town, walk} from "./madeUpTown";

// Whole made-up towns, built the way the worker builds a tile, with everything that stands in the street. An open door
// has to be walked through, in and out, whatever the width of the house, the way it faces and the slope it stands on (#272)

/** Can one stand all along the way up to the door? Coming from the side, a neighbor's wall may be there */
function isFree({collision, getGround}: Town, x: number, z: number, dx: number, dz: number): boolean {
	return [0, 0.3, 0.6, 0.9].every(d => {
		const [px, pz] = [x + dx * d, z + dz * d];
		const pushed = collision.push(px, pz, collision.getFloorHeight(px, pz, getGround(px, pz)) ?? getGround(px, pz), BodyRadius);

		return Math.hypot(pushed.x - px, pushed.z - pz) < 0.01;
	});
}

/** The ways through the door which fail, out of straight on and 30 degrees from either side, in and out again */
function getFailures(town: Town, door: Door, isMiddle: boolean = false): string[] {
	const {tile, getGround} = town;
	const length = Math.hypot(door.inX, door.inZ);
	const [nx, nz] = [door.inX / length, door.inZ / length];
	const middle = isMiddle ? getShutterPose(door) : door;
	const [doorX, doorZ] = [middle.x + tile.position.x, middle.z + tile.position.z];
	const interior = tile.interiors.find(o => o.door.x === door.x && o.door.z === door.z);
	const depth = (x: number, z: number): number => (x - doorX) * nx + (z - doorZ) * nz;

	return [0, 30, -30].flatMap(degrees => {
		const a = MathUtils.toRad(degrees);
		const [dx, dz] = [nx * Math.cos(a) - nz * Math.sin(a), nx * Math.sin(a) + nz * Math.cos(a)];
		const [startX, startZ] = [doorX - dx * 1.5, doorZ - dz * 1.5];

		if (degrees !== 0 && !isFree(town, startX, startZ, dx, dz)) {
			return [];
		}

		const floor = town.collision.getFloorHeight(startX, startZ, getGround(startX, startZ));
		const [x, z, feet] = walk(town, startX, startZ, floor ?? getGround(startX, startZ), dx, dz, 3.2);

		if (depth(x, z) < 0.6 || !isOnFloor(x - tile.position.x, z - tile.position.z, interior.floor)) {
			return [`in ${degrees}`];
		}

		const [outX, outZ] = walk(town, doorX + dx * 0.9, doorZ + dz * 0.9, feet, -dx, -dz, 2.4);

		return depth(outX, outZ) > -0.6 ? [`out ${degrees}`] : [];
	});
}

describe('every open door', () => {
	for (const [i, slope] of [0, 0.03, 0.06, 0.1].entries()) {
		for (const [j, degrees] of [10 * i, 50 + 10 * i].entries()) {
			it(`is walked through on a slope of ${slope}, streets turned by ${degrees} degrees`, async () => {
				const town = await buildTown(MathUtils.toRad(degrees), slope, 1 + i * 2 + j);
				const doors = town.collision.getDoors(town.tile);
				const failures = doors.map(door => [door.kind, Math.round(door.x), Math.round(door.z), ...getFailures(town, door)])
					.filter(list => list.length > 3);

				expect(doors.filter(({kind}) => kind === 'part').length).toBeGreaterThan(20);
				expect(doors.filter(({kind}) => kind === 'map').length).toBeGreaterThan(10);
				expect(failures).toEqual([]);

				const parts = doors.filter(({shutter}) => shutter);

				parts.forEach(door => {
					Object.assign(door.state, {isOpen: false, isLocked: false});
					Object.assign(door.shutter, {isOpen: true, lift: 1});
				});

				// With the shutter up one comes in where the small door was, and through the middle
				expect(parts.flatMap(door => [...getFailures(town, door), ...getFailures(town, door, true)])).toEqual([]);
			});
		}
	}
});
