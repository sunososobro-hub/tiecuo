import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import {LineData, TrainConfig} from "~/lib/scenery/train";
import {fillRow, findFrame, GateLength, getStationFrames, layFaces, slideGates, standFittings} from "~/lib/scenery/trainStations";
import {unpackShape} from "~/lib/scenery/trainSegments";

const Root = path.join(__dirname, '../../..');
const line: LineData = JSON.parse(fs.readFileSync(path.join(Root, 'src/resources/train/line.json'), 'utf8'));
const rules = JSON.parse(fs.readFileSync(path.join(Root, 'tools/train/train.json'), 'utf8'));
const frames = getStationFrames(line);
const stations = frames.map(frame => ({frame, stands: standFittings(line.fittings, frame, TrainConfig.gates)}));
const count = (what: string): Record<string, number> => Object.fromEntries(stations
	.map(({frame, stands}) => [frame.name.slice(0, -1), stands.filter(stand => stand.what === what).length]).filter(([, n]) => n));
/** Meters along the station and to the right of the line */
const place = (frame: typeof frames[number], x: number, z: number): [number, number] =>
	[(x - frame.x) * frame.north + (z - frame.z) * frame.east, (z - frame.z) * frame.north - (x - frame.x) * frame.east];

describe('the stations of the scenery train (#1328)', () => {
	test('things stand where the reference has them: gates at the eight stations with gates only', () => {
		expect(Object.keys(count('gate'))).toEqual(['民權西路', '劍潭', '復興崗', '忠義', '關渡', '竹圍', '紅樹林', '淡水']);
		expect(Object.keys(count('bench'))).toHaveLength(16);
		expect(Object.keys(count('board'))).toHaveLength(15);
		expect(Object.keys(count('beam'))).toHaveLength(12);
		expect(count('window')).toEqual({復興崗: 21, 忠義: 19, 關渡: 20, 竹圍: 15, 紅樹林: 17});
	});

	test('a gate opens before every doorway of the train where there are gates, and on its own track only', () => {
		for (const {frame, stands} of stations) {
			const gates = stands.filter(({what}) => what === 'gate');
			const doors = gates.filter(({isDoor}) => isDoor).map(({x, z}) => place(frame, x, z)).sort((a, b) => a[0] - b[0]);

			expect(doors).toHaveLength(gates.length ? TrainConfig.gates.doors.length : 0);
			doors.forEach(([along, right], i) => {
				expect(Math.abs(along - TrainConfig.gates.doors[i])).toBeLessThan(0.05);
				// clear of a car 3.18 m wide with its doors 5 cm out
				expect(Math.abs(right)).toBeGreaterThan(1.59 + 0.05 + 0.09);
				expect(Math.abs(right)).toBeLessThan(3);
			});
		}
	});

	test('gates leave no gap, stay within their row and are on the platform, the passengers inside', () => {
		for (const {frame, stands} of stations) {
			for (const {x, y, z, north, east, stretch} of stands.filter(({what}) => what === 'gate')) {
				expect(y).toBeCloseTo(frame.floor, 1);
				expect(stretch).toBeGreaterThan(0.1);
				expect(stretch).toBeLessThan(1.6);
				const isOn = (side: number): boolean => line.platforms.some(({d, corners}) => Math.abs(d - frame.distance) < 130 &&
					corners.reduce((inside, [ax, az], i) => {
						const [bx, bz] = corners[(i + 1) % corners.length];
						const [px, pz] = [x - east * side, z + north * side];

						return (az > pz) !== (bz > pz) && px < (bx - ax) * (pz - az) / (bz - az) + ax ? !inside : inside;
					}, false));

				expect(isOn(1)).toBe(true);
				expect(isOn(-1)).toBe(false);
			}
		}

		for (const doors of [[], [10, 17.4, 26.7], [1, 30]]) {
			const row = fillRow(60, GateLength, doors);
			row.slice(1).forEach(({at, stretch}, i) =>
				expect(at - stretch * 2 - (row[i].at + row[i].stretch * 2)).toBeCloseTo(0));
			expect(row.filter(({isDoor}) => isDoor).map(({at}) => at)).toEqual(doors.filter(at => at >= 2));
		}
	});

	// where somebody steps out of the train or walks along the edge, nothing but the gate stands
	test('nothing stands in the way between the doors and the middle of the platform', () => {
		for (const {frame, stands} of stations) {
			for (const {x, z} of stands.filter(({what}) => what === 'bench' || what === 'board')) {
				expect(Math.abs(place(frame, x, z)[1])).toBeGreaterThan(3.4);
			}
		}
	});

	test('the gates open for a train that stands, and shut when it goes', () => {
		const gates = {seconds: 1};
		expect(slideGates(0, false, 0.5, gates)).toBe(0);
		expect(slideGates(0, true, 0.5, gates)).toBe(0.5);
		expect(slideGates(0.8, true, 0.5, gates)).toBe(1);
		expect(slideGates(1, false, 0.25, gates)).toBe(0.75);
	});

	test('the red band is at the same height at every wall, and the dots of the strips across their whole width', () => {
		let [walls, strips] = [0, 0];

		for (const segment of line.segments) {
			const data = zlib.gunzipSync(fs.readFileSync(path.join(Root, 'src/resources/train', segment.file)));
			const rows = new Int16Array(data.buffer, data.byteOffset, data.length / 2);

			for (const chunk of segment.chunks) {
				for (const [key, first, number] of chunk.groups) {
					const {key: name, lay, tile} = line.materials[key];
					const {shape} = unpackShape(rows, first, number, segment.base);
					const frame = findFrame(frames, chunk.from + 100);

					if (name === 'tileRed') {
						const uv = layFaces(shape, chunk.x, chunk.z, lay, tile, frame);

						for (let i = 0; i < number; i++, walls++) {
							// down the picture from the floor: its one row goes from 0 up to -1
							expect(uv[i * 2 + 1]).toBeLessThan(0.02);
							expect(uv[i * 2 + 1]).toBeGreaterThan(-1.02);
						}
					} else if (name === 'tactile') {
						const uv = layFaces(shape, chunk.x, chunk.z, lay, tile, frame);

						for (let i = 0; i < number; i += 3, strips++) {
							const across = [0, 1, 2].map(k => uv[(i + k) * 2 + 1]);
							expect(Math.min(...across)).toBeCloseTo(0);
							expect(Math.max(...across)).toBeLessThan(1.2);
						}
					}
				}
			}
		}

		expect(walls).toBeGreaterThan(1000);
		expect(strips).toBeGreaterThan(50);
	});

	test('every rule names a material there is, and every picture of a station is in the library', () => {
		const keys = rules.materials.map(({key}: {key: string}) => key);
		const used = [...rules.stations.faces.flatMap(({from, to}: {from: string[]; to: string}) => [...from, to]), rules.stations.band.to];
		const files = Object.keys(JSON.parse(fs.readFileSync(path.join(Root, 'src/resources/libraryFiles.json'), 'utf8')));

		expect(used.filter((key: string) => !keys.includes(key))).toEqual([]);
		expect(line.materials.map(({key}) => key)).toEqual(keys);
		expect(line.materials.filter(({surface}) => surface && !files.some(file => file.includes(`/${surface}_1024_c`)))).toEqual([]);
	});

	test('the materials are those of train.json, and nothing is drawn with one that is gone', () => {
		expect(line.materials).toEqual(rules.materials.map(({from, ...material}: {from: string[]}) => material));
		expect(line.segments.flatMap(({chunks}) => chunks.flatMap(({groups}) => groups)).every(([key]) => key < line.materials.length)).toBe(true);
	});
});
