import {describe, expect, it} from "@jest/globals";
import planHouse, {createSides, House, Point} from "./housePlan";
import {isInSeenWall} from "./houseWalls";
import {WallThickness} from "./openBuilding";

// The camera indoors keeps off the walls as they are drawn: inside of the line that one bumps into (#1189)

const [Width, Depth] = [9, 11];
const house: House = planHouse({
	floors: [0, 1, 2].map(i => ({
		sides: createSides([[-Width / 2, 0], [Width / 2, 0], [Width / 2, -Depth], [-Width / 2, -Depth]] as Point[], WallThickness),
		floorHeight: i * 3.2, ceilingHeight: i * 3.2 + 3
	})),
	unit: 1, seed: 3, door: {x: 0, z: 0, inX: 0, inZ: -1}
});
const CameraRadius = 0.2;

describe('the walls as one sees them', () => {
	it('reach in from the outside of the house', () => {
		for (const {floorHeight} of house.storeys) {
			const isIn = (off: number): boolean => isInSeenWall(house, Width / 2 - off, -Depth + 1.5, floorHeight + 1.8, CameraRadius);

			expect(isIn(WallThickness)).toBe(true);
			expect(isIn(WallThickness + CameraRadius - 0.02)).toBe(true);
			expect(isIn(WallThickness + CameraRadius + 0.02)).toBe(false);
		}
	});

	it('are open in the doorways between two rooms, and closed beside and above them', () => {
		const all = house.storeys.flatMap(storey => storey.partitions.map(wall => ({...wall, floorHeight: storey.floorHeight})));

		expect(all.length).toBeGreaterThan(3);

		for (const {ax, az, bx, bz, from, to, lintel, floorHeight} of all) {
			const l = Math.hypot(bx - ax, bz - az);
			const isIn = (s: number, y: number): boolean => isInSeenWall(house, ax + (bx - ax) * s / l, az + (bz - az) * s / l, y, CameraRadius);

			expect(isIn((from + to) / 2, floorHeight + 1.6)).toBe(false);
			expect(isIn(from, floorHeight + 1.6)).toBe(true);
			expect(isIn((from + to) / 2, lintel)).toBe(true);
		}
	});
});
