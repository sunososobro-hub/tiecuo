import * as fs from "fs";
import * as path from "path";
import {toMap} from "./island";
import {Areas, getDistance, getFloor, getWalls, LandFile, readLand} from "./town";

const Folder = path.join(__dirname, '../../resources/reserved/town');
const slots = JSON.parse(fs.readFileSync(path.join(Folder, '../../modelSlots.json'), 'utf8')).models;
const [summit] = Areas;

test('every file and every thing of an area is there, and no other file is in the folder', () => {
	const named = [LandFile, ...Areas.flatMap(({files}) => Object.values(files))].sort();

	expect(fs.readdirSync(Folder).filter(name => !/\.(json|md)$/.test(name)).sort()).toEqual(named);

	for (const area of Areas) {
		for (const [slot, places] of Object.entries(area.props)) {
			expect(slots[slot]).toBeTruthy();
			places.forEach(place => expect([5, 6]).toContain(place.length));
		}
	}
});

test('floors: the highest one, slopes, nothing beside them', () => {
	expect(getFloor(summit, 0, -20)).toBeCloseTo(18.06);
	expect(getFloor(summit, 0, -45)).toBeCloseTo(20.16);
	// halfway down the stairs
	expect(getFloor(summit, 0, -2.5)).toBeCloseTo(15.56);
	expect(getFloor(summit, 60, 0)).toBeNull();
	expect(getDistance(summit, 0, -20)).toBe(0);
	expect(getDistance(summit, 50, -20)).toBe(10);
	expect(getWalls(summit, toMap(0, 0)).length % 18).toBe(0);
});

test('the land stays below every floor, and ends with its file', () => {
	const getLand = readLand(new Uint8Array(fs.readFileSync(path.join(Folder, LandFile))).buffer);

	for (const area of Areas) {
		const [x0, z0, x1, z1] = area.box;

		for (let x = x0; x <= x1; x++) {
			for (let z = z0; z <= z1; z++) {
				const at = toMap(x, z);
				const floor = getFloor(area, x, z);

				if (floor !== null && getLand(at.x, at.z) >= floor) {
					throw new Error(`${x}, ${z}: the land is as high as ${floor}`);
				}
			}
		}
	}

	expect(getLand(toMap(200, 0).x, toMap(200, 0).z)).toBeNull();
});
