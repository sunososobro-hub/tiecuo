jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));

import * as fs from "fs";
import * as path from "path";
import {PMTiles} from "pmtiles";
import getMapmoor from "~/lib/mapmoor";
import type {ExtraLand} from "../../../mapmoor/terrain";
import {FolkPoses} from "~/app/world/folk/folkPose";
import {Folk, FolkFile, getHour, getMost, getPlace, isOut, pickBody, planRound} from "./folk";
import {Island, toMap} from "./island";
import {Area, AreaNames, getDistance, getFloor, LandFiles, readLands, setPaving} from "./town";

const Folder = path.join(__dirname, '../../resources/reserved/town');
const read = (name: string): ArrayBuffer => new Uint8Array(fs.readFileSync(path.join(Folder, name))).buffer;
const Areas: Area[] = AreaNames.map(name => JSON.parse(fs.readFileSync(path.join(Folder, `${name}.json`), 'utf8')));
const {lines, people}: FolkFile = JSON.parse(fs.readFileSync(path.join(Folder, 'folk.json'), 'utf8'));
const getLand = readLands(LandFiles.map(read));

Areas.filter(area => area.paved).forEach(area => setPaving(area, read(area.paved.file)));

// beyond the town and its blocks one stands on the island's own heights, as in the game
const heights = fs.readFileSync(path.join(__dirname, '../../../tools/map/island/heights.pmtiles'));
const archive = new PMTiles({getKey: (): string => 'heights', getBytes: async (at, length): Promise<{data: ArrayBuffer}> => ({data: new Uint8Array(heights.subarray(at, at + length)).buffer})});
let island: ExtraLand;

beforeAll(async () => {
	island = getMapmoor().createExtraLand({...Island, getHeightTile: async (zoom, x, y) => (await archive.getZxy(zoom, x, y))?.data ?? null});
	await island.loadFine();
});

/** What one stands on there, nearest to a height */
function getStand(x: number, z: number, height: number): number {
	const at = toMap(x, z);
	const found = [getLand(at.x, at.z) ?? island.getLand(at.x, at.z), ...Areas.filter(area => getDistance(area, x, z) === 0).map(area => getFloor(area, x, z))].filter(y => y !== null);

	return found.reduce((best, y) => Math.abs(y - height) < Math.abs(best - height) ? y : best, -Infinity);
}

test('everybody is somewhere, does something there is a motion for and says something', () => {
	expect(people.length).toBeGreaterThan(300);

	for (const folk of people) {
		expect(!!folk.at).not.toBe(!!folk.line);
		expect(folk.who).toMatch(/^(fe)?male (young|middle|old)$/);
		[folk.do, folk.carry].filter(Boolean).forEach(pose => expect(Object.keys(FolkPoses)).toContain(pose));

		if (typeof folk.says === 'string') {
			expect(lines[folk.says]?.length).toBeGreaterThan(0);
		}
	}
});

test('their feet are on the ground', () => {
	const off: [Folk, number[], number][] = [];

	for (const folk of people) {
		for (const [x, z, y] of folk.line ?? [[folk.at[0], folk.at[2], folk.at[1]]]) {
			const stand = getStand(x, z, y);

			// on a cushion, a stool or a step
			if (Math.abs(stand - y) > (folk.line ? 0.1 : 0.5)) {
				off.push([folk, [x, y, z], stand]);
			}
		}
	}

	expect(off.map(([{seed, name}, at, stand]) => `${seed} ${name ?? ''} ${at} ${stand.toFixed(2)}`)).toEqual([]);
});

test('the hours of the day, also past midnight', () => {
	expect(isOut({}, 3)).toBe(true);
	expect(isOut({hours: [6, 21]}, 21)).toBe(false);
	expect(isOut({hours: [21, 5]}, 23)).toBe(true);
	expect(isOut({hours: [21, 5]}, 12)).toBe(false);
	// six in the evening in Taiwan
	expect(getHour(Date.parse('2026-06-15T10:00:00Z'))).toBeCloseTo(18);
});

test('there and back with a stop, and round', () => {
	const back = planRound({line: [[0, 0, 1, 5, 2], [10, 0, 2]], speed: 2});

	expect(back.seconds).toBe(15);
	expect(getPlace(back, 3)).toEqual({x: 0, y: 1, z: 0, turn: 2, isWalking: false});
	expect(getPlace(back, 7.5)).toMatchObject({x: 5, y: 1.5, isWalking: true});
	expect(getPlace(back, 7.5).turn).toBeCloseTo(Math.PI / 2);
	expect(getPlace(back, 12.5).turn).toBeCloseTo(-Math.PI / 2);
	expect(getPlace(back, 16)).toEqual(getPlace(back, 1));
	expect(planRound({line: [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]], round: 1, speed: 1}).seconds).toBe(40);
});

test('a body of the sex and about the age', () => {
	const bodies = [{sex: 'male', age: 0.5}, {sex: 'female', age: 0.2}, {sex: 'female', age: 0.85}, {sex: 'male', age: 0.5}];

	expect(pickBody('female old', 1, bodies)).toBe(2);
	expect(pickBody('male old', 1, bodies)).toBe(3);
	expect(pickBody('male old', 2, bodies)).toBe(0);
});

test('a lighter picture has fewer of them, the lightest as few as a phone', () => {
	expect([8, 6, 4, 2].map(detail => getMost(detail, false).all)).toEqual([56, 56, 36, 20]);
	expect(getMost(2, false)).toEqual(getMost(5, true));
});
