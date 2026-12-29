import {expect, it, jest} from "@jest/globals";

// Only for hipped roofs, and Jest cannot load it
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {}}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import {buildTown, Town} from "~/app/world/interiors/madeUpTown";

// Houses are opened a few steps in each frame, and stay open when a shop comes into the tile (#711)

const [X, Z] = [300, 300];
const openAll = ({collision, tile, getGround}: Town, ms?: number): number => {
	let calls = 1;

	while (!collision.openNear(tile.position.x + X, tile.position.z + Z, getGround, ms)) {
		calls++;
	}

	return calls;
};
const describeHouses = ({tile}: Town): unknown[] => tile.interiors
	.map(({door, floorHeight, furniture, vertices}) => ({door, floorHeight, furniture, count: vertices.length}))
	.sort((a, b) => a.door.x - b.door.x || a.door.z - b.door.z);

it('opens the same houses a step at a time as all at once', async () => {
	const [atOnce, slowly] = [await buildTown(0.4, 0.02, 5, true, false), await buildTown(0.4, 0.02, 5, true, false)];

	expect(openAll(atOnce)).toBe(1);
	expect(atOnce.tile.interiors.length).toBeGreaterThan(3);
	expect(openAll(slowly, 0)).toBeGreaterThan(atOnce.tile.interiors.length * 10);
	expect(describeHouses(slowly)).toEqual(describeHouses(atOnce));
});

it('leaves the houses open that a new shop does not cut, with their doors', async () => {
	const town = await buildTown(0.4, 0.02, 5, true, false);
	const {collision, tile} = town;

	openAll(town);

	const before = [...tile.interiors];
	const doors = collision.getDoors(tile).filter(({kind}) => kind === 'map');
	const [cut] = Array.from(tile.buildingOffsetMap.keys()).filter(id => !tile.isBuildingVisible(id));
	let gone: unknown[] = null;

	tile.cutBuildings = new Map();
	tile.removeInteriors = (all): void => {
		gone = Array.from(all.values());
		tile.interiors.splice(0, Infinity, ...tile.interiors.filter(interior => !all.has(interior)));
	};
	collision.rebuild(tile, () => tile.cutBuildings.set(cut, []));

	expect(gone).toEqual([cut]);
	expect(tile.interiors).toHaveLength(before.length - 1);
	expect(tile.interiors.every(interior => before.includes(interior))).toBe(true);

	const left = collision.getDoors(tile).filter(({kind}) => kind === 'map');

	expect(left).toHaveLength(doors.length - 1);
	expect(left.every(door => doors.includes(door))).toBe(true);
	// nothing is opened twice
	openAll(town);
	expect(tile.interiors).toHaveLength(before.length - 1);
});
