import {expect, it, jest} from "@jest/globals";

// Only for hipped roofs, and Jest cannot load it
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {}}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import {buildTown} from "~/app/world/interiors/madeUpTown";
import {createRandom} from "~/street/interior";

// The camera behind the person goes through the walls and doors around once in a frame (#711), and has to see the same

const [Reach, Radius] = [4.1, 0.3];

it('finds the walls and ceilings that push and getHeadroom find', async () => {
	const {collision, tile, getGround} = await buildTown(0.4, 0.02, 5, true, false);
	const random = createRandom(7);
	const counts = {blocked: 0, free: 0, covered: 0};

	collision.getTrunks = (x, z, reach): {x: number; z: number; radius: number}[] => {
		const [tx, tz] = [Math.round(x / 9) * 9, Math.round(z / 9) * 9];

		return Math.abs(tx - x) <= reach && Math.abs(tz - z) <= reach ? [{x: tx, z: tz, radius: 0.3}] : [];
	};
	collision.openNear(tile.position.x + 300, tile.position.z + 300, getGround);
	// some of the doors stand open
	collision.getDoors(tile).forEach(({state}, i) => state.isOpen = i % 2 === 0);

	const doors = collision.getDoors(tile).filter(({x, z}) => Math.hypot(x - 300, z - 300) < 40);

	expect(doors.length).toBeGreaterThan(3);

	for (let i = 0; i < 400; i++) {
		const door = doors[Math.floor(random() * doors.length)];
		const [x, z] = [tile.position.x + door.x + random() * 10 - 5, tile.position.z + door.z + random() * 10 - 5];
		const feet = door.floorHeight + (random() < 0.2 ? 3 : 0);
		const around = collision.lookAround(x, z, feet, Reach, Radius);

		for (let k = 0; k < 40; k++) {
			const [px, pz] = [x + (random() * 2 - 1) * Reach, z + (random() * 2 - 1) * Reach];
			const pushed = collision.push(px, pz, feet, Radius);
			const isInWay = Math.hypot(pushed.x - px, pushed.z - pz) > 0.01;
			const headroom = collision.getHeadroom(px, pz, feet);

			expect(around.isInWay(px, pz)).toBe(isInWay);
			expect(around.getHeadroom(px, pz)).toBe(headroom);
			counts[isInWay ? 'blocked' : 'free']++;
			counts.covered += headroom === null ? 0 : 1;
		}
	}

	expect(Math.min(counts.blocked, counts.free, counts.covered)).toBeGreaterThan(300);
});

it('knows the walls of a tile ahead a step at a time, and at once where somebody stands', async () => {
	const [ahead, here] = [await buildTown(0.4, 0.02, 5, true, false), await buildTown(0.4, 0.02, 5, true, false)];
	const roofs = ({collision, tile}: typeof ahead): (number | null)[] => Array.from({length: 400}, (_, i) => (
		collision.getRoofHeight(tile.position.x + 200 + i % 20 * 8, tile.position.z + 200 + Math.floor(i / 20) * 8)
	));
	const grids = (ahead.collision as unknown as {grids: WeakMap<object, unknown>}).grids;
	let calls = 0;

	for (; !grids.has(ahead.tile) && calls < 1000; calls++) {
		ahead.collision.prepareNear(ahead.tile.position.x - 100, ahead.tile.position.z + 300, 0);
	}

	expect(calls).toBeGreaterThan(1);
	expect(calls).toBeLessThan(1000);
	expect(roofs(ahead)).toEqual(roofs(here));
	expect(roofs(here).some(height => height !== null)).toBe(true);
});
