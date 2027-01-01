import * as fs from "fs";
import * as path from "path";
import {toMap} from "./island";
import {Areas, getDistance, getFloor, getWalls, isBuilt, LandFile, readLand, setPaving} from "./town";

const Folder = path.join(__dirname, '../../resources/reserved/town');
const slots = JSON.parse(fs.readFileSync(path.join(Folder, '../../modelSlots.json'), 'utf8')).models;
const [summit, street] = Areas;
const read = (name: string): ArrayBuffer => new Uint8Array(fs.readFileSync(path.join(Folder, name))).buffer;

Areas.filter(area => area.paved).forEach(area => setPaving(area, read(area.paved.file)));

test('every file and every thing of an area is there, and no other file is in the folder', () => {
	const named = [LandFile, ...Areas.flatMap(({files, paved}) => [...Object.values(files), ...paved ? [paved.file] : []])].sort();

	expect(fs.readdirSync(Folder).filter(name => !/\.(json|md)$/.test(name)).sort()).toEqual(named);

	for (const area of Areas) {
		for (const [slot, places] of Object.entries(area.props)) {
			expect(slots[slot]).toBeTruthy();
			places.forEach(place => expect([5, 6, 7]).toContain(place.length));
		}

		for (const slot of [...area.big ?? [], ...Object.keys(area.leaveOut ?? {})]) {
			expect(area.props[slot]).toBeTruthy();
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

test('the paving of the old street: up from the road to the plaza, nothing beside it', () => {
	expect(getFloor(street, -14.6, 140)).toBeCloseTo(4.06, 1);
	// the top step, at the plaza
	expect(getFloor(street, 0, 12)).toBeCloseTo(13, 0);
	expect(getFloor(street, -34, 60)).toBeNull();
});

test('nothing grows on what is built, and it does beyond', () => {
	// the paving by the arch, and the yard of the temple
	expect(isBuilt(street, -12.5, 140)).toBe(true);
	expect(isBuilt(summit, 0, -20)).toBe(true);
	expect(isBuilt(street, -34, 60)).toBe(false);
	expect(isBuilt(street, 60, 60)).toBe(false);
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
