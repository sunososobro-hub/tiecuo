import {describe, expect, it, jest} from "@jest/globals";

// Only for hipped roofs, and Jest cannot load it
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {}}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import MathUtils from "~/lib/math/MathUtils";
import {buildTown, Town} from "../interiors/madeUpTown";
import {isMoving, isRaised} from "../interiors/shutters";
import {Room} from "~/app/controls/WalkCollision";
import Householder, {Neighbourhood, Visitor} from "./Householder";
import {Home} from "./Settlement";

const Scale = MathUtils.getMercatorScaleFactorForTile(54822, 28050, 16);

interface Log {
	said: string[];
	out: {x: number; z: number}[];
}

/** Everybody is at home everywhere, unless told otherwise */
function makeStreet({collision}: Town, over: Partial<Neighbourhood> = {}): Log & {around: Neighbourhood} {
	const log: Log = {said: [], out: []};

	return {...log, around: {
		collision,
		getHome: id => ({id, residents: [{id: `${id}/0/0`}, {id: `${id}/0/1`}]}) as unknown as Home,
		isEmpty: () => false,
		isAway: () => false,
		isOwn: () => false,
		isCareful: () => false,
		lookOf: () => 0,
		say: line => void log.said.push(line),
		putOut: (x, z) => void log.out.push({x, z}),
		playDoor: (): void => {},
		...over
	}};
}

/** Every opened house, by its room */
function listRooms({collision, tile}: Town): Room[] {
	return tile.interiors.map(({door}) => collision.findRoom(
		door.x + tile.position.x + door.inX * 1.5 * Scale, door.z + tile.position.z + door.inZ * 1.5 * Scale
	)).filter(Boolean);
}

/** So many metres past the doorway */
function at({door, floorHeight}: Room, depth: number, seconds: number = 0.1): Visitor {
	return {
		x: door.x + door.inX * depth * Scale, z: door.z + door.inZ * depth * Scale, feet: floorHeight, scale: Scale, seconds, isFree: true
	};
}

const reset = ({leaf: {state, shutter}}: Room): void => {
	Object.assign(state, {isLocked: false, isOpen: !shutter || shutter.hasDoor, swing: 1});

	if (shutter && !shutter.hasDoor) {
		Object.assign(shutter, {isOpen: true, lift: 1});
	}
};

describe('somebody at home', () => {
	it('puts out whoever stays, in every house, and locks the door', async () => {
		const town = await buildTown(0, 0, 1);
		const rooms = listRooms(town);
		const kinds = new Set<string>();
		let met = 0;

		expect(rooms.length).toBeGreaterThan(50);

		for (const room of rooms) {
			reset(room);
			const street = makeStreet(town);
			const {said, out, around} = street;
			const householder = new Householder();

			expect(room.houseId).toBeDefined();

			for (let i = 0; i < 200 && out.length === 0; i++) {
				householder.update(at(room, 1.2), around);
			}

			// a small shop full of things may have no place for anybody to stand
			if (!householder.shown) {
				continue;
			}

			met++;
			kinds.add(room.leaf.kind);
			expect(said).toHaveLength(2);
			expect(out).toHaveLength(1);
			expect((out[0].x - room.door.x) * room.door.inX + (out[0].z - room.door.z) * room.door.inZ).toBeLessThan(-Scale);
			expect(room.leaf.state).toMatchObject({isOpen: false, isLocked: true});
			expect(room.leaf.shutter?.isOpen ?? false).toBe(false);
			// stands on the floor, clear of the walls and the furniture
			const {walker, y} = householder.shown;
			expect(room.isFloor(walker.x, walker.z)).toBe(true);
			const pushed = town.collision.push(walker.x, walker.z, y, 0.29 * Scale);
			expect(Math.hypot(pushed.x - walker.x, pushed.z - walker.z)).toBeLessThan(0.01);
		}

		process.stdout.write(`${met} of ${rooms.length} houses\n`);
		expect(kinds.size).toBe(2);
		expect(met / rooms.length).toBeGreaterThan(0.9);
	}, 600000);

	it('minds nobody who leaves in time, and none in an empty house, their own, or while held', async () => {
		const town = await buildTown(0.7, 0.03, 2);
		const room = listRooms(town).find(({leaf}) => leaf.kind === 'part' && leaf.shutter.hasDoor);
		const stay = (over: Partial<Neighbourhood>, visitor: Partial<Visitor> = {}): Log => {
			reset(room);
			const street = makeStreet(town, over);
			const householder = new Householder();

			for (let i = 0; i < 300; i++) {
				householder.update({...at(room, 1.2), ...visitor}, street.around);
			}

			return street;
		};

		for (const log of [stay({isEmpty: () => true}), stay({isAway: () => true}), stay({isOwn: () => true}), stay({getHome: () => null}), stay({}, {isFree: false})]) {
			expect(log).toMatchObject({said: [], out: []});
		}

		reset(room);
		const {said, out, around} = makeStreet(town);
		const householder = new Householder();

		for (let i = 0; i < 20; i++) {
			householder.update(at(room, 1.2), around);
		}

		expect(said).toHaveLength(1);
		// in the doorway the door is not shut on anybody
		householder.update(at(room, 0), around);
		expect(room.leaf.state.isOpen).toBe(true);

		householder.update(at(room, -2), around);
		expect(room.leaf.state).toMatchObject({isOpen: false, isLocked: true});
		expect(out).toHaveLength(0);

		// shut: nobody is to be seen any more
		room.leaf.state.swing = 0;
		householder.update(at(room, -2), around);
		expect(householder.shown).toBeNull();
	}, 600000);

	it('is seen as soon as the door opens, not before', async () => {
		const town = await buildTown(0, 0, 1);
		const room = listRooms(town).find(({leaf}) => leaf.kind === 'part' && leaf.shutter.hasDoor);
		const {around, said} = makeStreet(town);
		const householder = new Householder();
		const {state, shutter} = room.leaf;

		Object.assign(state, {isOpen: false, isLocked: false, swing: 0});
		expect(isMoving(shutter) || isRaised(shutter)).toBe(false);

		for (let i = 0; i < 20; i++) {
			householder.update(at(room, -1.2), around);
		}

		expect(householder.shown).toBeNull();
		state.isOpen = true;

		for (let i = 0; i < 5; i++) {
			householder.update(at(room, -1.2), around);
		}

		expect(householder.shown).not.toBeNull();
		// nobody has come in yet
		expect(said).toHaveLength(0);
	}, 600000);
});
