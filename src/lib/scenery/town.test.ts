import * as fs from "fs";
import * as path from "path";
import parseGLB from "~/app/objects/models/parseGLB";
import {toMap} from "./island";
import {Areas, getDistance, getFloor, getWalls, isBuilt, LandFile, readLand, readWood, setPaving} from "./town";

const Folder = path.join(__dirname, '../../resources/reserved/town');
/** Pixels of a picture for a meter */
const LeastPixels = 30;
const slots = JSON.parse(fs.readFileSync(path.join(Folder, '../../modelSlots.json'), 'utf8')).models;
const [summit, street, river] = Areas;
const read = (name: string): ArrayBuffer => new Uint8Array(fs.readFileSync(path.join(Folder, name))).buffer;

Areas.filter(area => area.paved).forEach(area => setPaving(area, read(area.paved.file)));

test('every file and every thing of an area is there, and no other file is in the folder', () => {
	const named = [LandFile, ...Areas.flatMap(({files, paved, wood}) => [...Object.values(files), ...paved ? [paved.file] : [], ...wood ? [wood.file] : []])].sort();

	expect(fs.readdirSync(Folder).filter(name => !/\.(json|md)$/.test(name)).sort()).toEqual(named);

	for (const area of Areas) {
		for (const [slot, places] of Object.entries(area.props)) {
			expect(slots[slot]).toBeTruthy();
			places.forEach(place => expect([5, 6, 7]).toContain(place.length));
		}

		if (area.wood) {
			const places = readWood(area, read(area.wood.file));

			Object.keys(places).forEach(slot => expect(slots[slot]).toBeTruthy());
			expect(Object.values(places).flat().every(([x, y, z, , tall, wide]) => x > -150 && x < 150 && z > -150 && z < 200 && y > -2 && y < 60 && tall > 0.2 && wide > 0.2)).toBe(true);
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
	// in the river, and on the slope beside it
	expect(isBuilt(river, 30.6, 60)).toBe(true);
	expect(isBuilt(river, 22.6, 75)).toBe(false);
});

test('the land stays below every floor, and ends with its file', () => {
	const getLand = readLand(new Uint8Array(fs.readFileSync(path.join(Folder, LandFile))).buffer);

	// the others are looked at as they are drawn, in island.test.ts
	for (const area of Areas.filter(({isExact}) => !isExact)) {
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

/** Width and height out of the head of a WebP file */
function getPictureSize(bytes: Uint8Array): number[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const kind = String.fromCharCode(...bytes.subarray(12, 16));

	if (kind === 'VP8X') {
		return [view.getUint16(24, true) + (bytes[26] << 16) + 1, view.getUint16(27, true) + (bytes[29] << 16) + 1];
	}

	if (kind === 'VP8L') {
		const bits = view.getUint32(21, true);

		return [(bits & 0x3fff) + 1, (bits >> 14 & 0x3fff) + 1];
	}

	return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
}

test('no picture is so coarse that one sees its pixels: a page may have been captured with its first tiny ones', () => {
	for (const name of fs.readdirSync(Folder).filter(file => file.endsWith('.glb'))) {
		const {position, uv, indices, parts} = parseGLB(read(name));

		for (const {image, name: material, start, count} of parts.filter(part => part.image && /sheet/.test(part.name))) {
			const [width, height] = getPictureSize(image.bytes);

			for (let i = start; i < start + count; i += 3) {
				const [a, b, c] = indices.subarray(i, i + 3);
				const [ab, ac] = [b, c].map(v => [0, 1, 2].map(k => position[v * 3 + k] - position[a * 3 + k]));
				const [u, v] = [b, c].map(corner => [0, 1].map(k => (uv[corner * 2 + k] - uv[a * 2 + k]) * [width, height][k]));
				const area = Math.hypot(ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]);
				const pixels = Math.sqrt(Math.abs(u[0] * v[1] - u[1] * v[0]) / area);

				if (area > 0.5 && pixels < LeastPixels) {
					throw new Error(`${name}, ${material}: ${pixels.toFixed(0)} pixels for a meter at ${position.subarray(a * 3, a * 3 + 3).join(', ')}`);
				}
			}
		}
	}
});
