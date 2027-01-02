import {describe, expect, it} from "@jest/globals";
import planBlockInSteps from "./blockPlan";
import {createSides, getCorners, getSignedArea, getStairArea, House, isInRing, Point, Side} from "./housePlan";
import {furnishFlatsInSteps} from "./houseRooms";
import {hasShowerPlace} from "./flatBath";
import {WallThickness} from "./openBuilding";
import {finish} from "~/lib/steps";

// Blocks of flats that no straight corridor goes with (#1189)

const door = {x: 0, z: 0, inX: 0, inZ: 1};

const plan = (corners: Point[], seed: number, storeys: number = 4): House => finish(planBlockInSteps({
	floors: [0, 1, 2].map(i => ({sides: createSides(corners, WallThickness), floorHeight: i * 3.2, ceilingHeight: i * 3.2 + 3})),
	unit: 1, meter: 1.1, seed, door
}, storeys));

const Shapes: Record<string, Point[]> = {
	tiny: [[-4, 0], [4, 0], [4, 8], [-4, 8]],
	shallow: [[-20, 0], [20, 0], [20, 6.2], [-20, 6.2]],
	deep: [[-17, 0], [17, 0], [17, 40], [-17, 40]],
	l: [[-22, 0], [22, 0], [22, 13], [-10, 13], [-10, 46], [-22, 46]],
	u: [[-16, 0], [16, 0], [16, 20], [9, 20], [9, 6.5], [-9, 6.5], [-9, 20], [-16, 20]],
	askew: [[-10, 0], [12, 0], [24, 30], [2, 36]]
};

const areaOf = (room: Side[]): number => Math.abs(getSignedArea(getCorners(room)));

describe('a block of flats of an odd shape', () => {
	it.each(Object.keys(Shapes))('has flats on every floor that one comes into from the hall: %s', name => {
		const whole = areaOf(createSides(Shapes[name], WallThickness));

		for (let seed = 1; seed <= 3; seed++) {
			const {storeys, flights, unit} = plan(Shapes[name], seed);

			expect(storeys).toHaveLength(3);

			for (const {rooms, flats} of storeys) {
				const hall = getCorners(rooms[0]);
				const isDoor = ({gaps, isPartition}: Side): boolean => isPartition && gaps.some(({kind}) => kind === 'door');

				expect(flats.length).toBeGreaterThanOrEqual(name === 'tiny' ? 1 : 2);
				expect(getStairArea(flights[0], unit).every(([x, z]) => isInRing(x, z, hall))).toBe(true);
				expect(flats.every(flat => rooms[flat.rooms[0]].some(isDoor))).toBe(true);
				// little is left over, and nothing is there twice
				expect(rooms.reduce((sum, room) => sum + areaOf(room), 0) / whole).toBeGreaterThan(0.9);
				expect(rooms.reduce((sum, room) => sum + areaOf(room), 0) / whole).toBeLessThan(1.0001);
			}

			expect(isInRing(door.x, door.z + 1, getCorners(storeys[0].rooms[0]))).toBe(true);
		}
	});

	it('looks the same every time', () => {
		expect(plan(Shapes.l, 5)).toEqual(plan(Shapes.l, 5));
	});

	it('has a lift from six storeys on', () => {
		expect(plan(Shapes.l, 1, 5).storeys[1].lift).toBeUndefined();
		expect(plan(Shapes.l, 1, 6).storeys[1].lift).toBeDefined();
	});

	it('is left alone where nobody could live', () => {
		expect(plan([[-30, 0], [30, 0], [30, 3], [-30, 3]], 1)).toBeNull();
		expect(plan([[-3, 0], [3, 0], [3, 4], [-3, 4]], 1)).toBeNull();
	});
});

describe('the bathroom of a flat', () => {
	it('has room for a shower that is not behind its door', () => {
		const room = createSides([[0, 0], [2.3, 0], [2.3, 2.3], [0, 2.3]], 0.06).map(side => ({...side, isPartition: true}));
		const withDoor = (from: number): Side[] => room.map((side, i) => (
			i ? side : {...side, gaps: [{from, to: from + 1.1, bottom: 0, top: 2.2, kind: 'door' as const}]}
		));

		expect(hasShowerPlace(room, 1)).toBe(true);
		// the door takes up the middle of a room this small
		expect(hasShowerPlace(withDoor(0.6), 1)).toBe(false);
	});

	it('is there in every flat of a block, with the shower in it', () => {
		for (const name of Object.keys(Shapes)) {
			for (let seed = 1; seed <= 2; seed++) {
				const house = plan(Shapes[name], seed);
				const showers = finish(furnishFlatsInSteps(house, 1, seed, door)).filter(({model}) => model === 'shower_stall');
				const {rooms, flats} = house.storeys[1];
				const without = flats.filter(flat => !showers.some(({x, z}) => flat.rooms.some(i => isInRing(x, z, getCorners(rooms[i])))));

				expect([name, seed, without.length]).toEqual([name, seed, 0]);
			}
		}
	}, 30000);
});
