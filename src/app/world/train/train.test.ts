import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import {buildProfile, getTrainInput, isInside, isOnStation, LineData, ProfileStep, TrainConfig, wantsTrain} from "~/lib/scenery/train";
import TrainLine from "~/app/world/train/TrainLine";
import {Alignment} from "~/lib/scenery/trainGround";
import {cutRing, fillFineRing, FineRings, GroundCut, RingCells, RingCorners} from "~/app/three/ringGrid";
import {CellSize, LevelSquares} from "~/lib/earthworks/grid";
import leaveOutRail from "~/lib/tile-processing/tile3d/railAside";
import {getGameParams} from "~/app/world/worker/gameHooks";
import {getLineRail} from "~/lib/scenery/train";
import MathUtils from "~/lib/math/MathUtils";

const Root = path.join(__dirname, '../../../..');
const line: LineData = JSON.parse(fs.readFileSync(path.join(Root, 'src/resources/train/line.json'), 'utf8'));
const THREE = require('three');
const flat = (): number => 2;

// the car `rail` takes over from the reference paints its own sign; nothing of it is drawn
const pen = new Proxy({}, {
	get: () => (): object => ({width: 0, addColorStop: (): void => undefined}),
	set: (): boolean => true
});
beforeAll(() => {
	(global as any).document = {createElement: (): object => ({getContext: (): object => pen})};
});
afterAll(() => {
	delete (global as any).document;
});

const drive = (train: TrainLine, until: (t: TrainLine) => boolean, throttle: number): number => {
	let frames = 0;

	while (!until(train) && frames < 100000) {
		train.step(throttle, false, 0.1);
		frames++;
	}

	return frames / 10;
};

describe('the scenery train (#1163)', () => {
	// a newer version over there with very different numbers has to be looked at by somebody
	test('the shapes are those of the pinned commit', () => {
		const rules = JSON.parse(fs.readFileSync(path.join(Root, 'tools/train/train.json'), 'utf8'));
		const pin = fs.readFileSync(path.join(Root, 'partmoor/rail/vendor/train_sim.mjs'), 'utf8');

		expect(line.source.commit).toBe('4be6a36a4fbad5b95e253a68522c0f03d9e6e4cd');
		expect(rules.commit).toBe(line.source.commit);
		expect(pin).toContain(line.source.commit);
		expect(line.objects).toEqual({
			'山_關渡.txt': 110, '淡水站.txt': 171, '竹圍站.txt': 504, '竹圍站天橋.txt': 185, '紅樹林站.txt': 495,
			'路基_北投至淡水.txt': 1351, '軌旁_北投至淡水.txt': 673, '近軌_民權西路至淡水_校正.txt': 2169, '道岔橋面.txt': 116, '關渡站.txt': 251
		});
		expect(line.trackLength).toBeCloseTo(6304.8, 0);
		expect(line.stations.map(s => s.name)).toEqual(['關渡站', '竹圍站', '紅樹林站', '淡水站']);
		expect(line.tunnels).toHaveLength(1);
		expect(line.mouths).toEqual([[13341.4, 13460.7]]);

		const bytes = zlib.gunzipSync(fs.readFileSync(path.join(Root, 'src/resources/train/line.bin.gz'))).length;
		expect(bytes).toBe(line.vertices * 8);
	});

	// on the viaduct before 淡水 the ballast and the slab were both there, centimetres apart: dark and light by turns
	test('where a slab lies, no ballast is drawn with it', () => {
		const file = zlib.gunzipSync(fs.readFileSync(path.join(Root, 'src/resources/train/line.bin.gz')));
		const rows = new Int16Array(file.buffer, file.byteOffset, file.length / 2);
		const ballast = line.materials.findIndex(m => m.key === 'ballast');
		let [viaduct, before] = [0, 0];

		for (const chunk of line.chunks) {
			for (const [key, first, count] of chunk.groups) {
				for (let i = first; key === ballast && i < first + count; i++) {
					const d = line.from + (rows[i * 4 + 3] & 0xffff) / 4;
					viaduct += d > 18800 && d < 19150 ? 1 : 0;
					before += d > 18300 && d < 18600 ? 1 : 0;
				}
			}
		}

		expect(viaduct).toBeLessThan(100);
		expect(before).toBeGreaterThan(1000);
	});

	// where the ballast track ends and the slab begins: what is left of the ballast there must not lie in the slab's face
	test('no ballast shows through the slab where it begins', () => {
		const file = zlib.gunzipSync(fs.readFileSync(path.join(Root, 'src/resources/train/line.bin.gz')));
		const rows = new Int16Array(file.buffer, file.byteOffset, file.length / 2);
		// triangles of one material between two d, in meters
		const between = (key: string, from: number, to: number): number[][][] => line.chunks.flatMap(chunk =>
			chunk.groups.flatMap(([material, first, count]) => {
				const found: number[][][] = [];

				for (let i = first; line.materials[material].key === key && i < first + count; i += 3) {
					const d = line.from + (rows[i * 4 + 3] & 0xffff) / 4;

					if (d > from && d < to) {
						found.push([0, 1, 2].map(k => [
							chunk.x + rows[(i + k) * 4] / 100, rows[(i + k) * 4 + 1] / 100, chunk.z + rows[(i + k) * 4 + 2] / 100
						]));
					}
				}

				return found;
			})
		);
		const concrete = between('concrete', 18600, 18760);
		const ballast = between('ballast', 18600, 18760);
		// how high a material lies at a point of the map, over the triangles that cover it
		const top = (triangles: number[][][], x: number, z: number): number => triangles.reduce((high, [a, b, c]) => {
			const den = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
			const s = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / den;
			const t = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / den;

			return Math.abs(den) > 1e-3 && s >= 0 && t >= 0 && s + t <= 1 ?
				Math.max(high, a[1] + s * (b[1] - a[1]) + t * (c[1] - a[1])) : high;
		}, -Infinity);
		let flush = 0;

		for (let d = 18656; d < 18696; d++) {
			const i = line.path.findIndex(row => row[0] > d);
			const [from, to] = [line.path[i - 1], line.path[i]];
			const f = (d - from[0]) / (to[0] - from[0]);
			const length = Math.hypot(to[1] - from[1], to[2] - from[2]);

			for (let off = -7; off <= 7; off += 0.25) {
				const x = from[1] + (to[1] - from[1]) * f - (to[2] - from[2]) / length * off;
				const z = from[2] + (to[2] - from[2]) * f + (to[1] - from[1]) / length * off;
				const over = top(ballast, x, z) - top(concrete, x, z);

				// flush with it or a little over it, as the reference has them
				flush += over > -0.04 && over < 0.15 ? 1 : 0;
			}
		}

		// the reference's own pieces give hundreds
		expect(flush).toBeLessThan(5);
	});

	test('the buildings of the map give way at the stations only', () => {
		const at = (lat: number, lon: number): boolean => {
			const {x, y} = MathUtils.degrees2meters(lat, lon);

			return isOnStation(x, y);
		};

		expect(TrainConfig.sites).toHaveLength(line.stations.length);
		// the platform of 關渡 where ?train begins
		expect(at(TrainConfig.start.lat, TrainConfig.start.lon)).toBe(true);
		// 60 m west of it, and between two stations
		expect(at(TrainConfig.start.lat, TrainConfig.start.lon - 0.0006)).toBe(false);
		expect(at(25.146142, 121.459461)).toBe(false);
	});

	test('nothing of it without ?train', () => {
		expect(TrainConfig.on).toBe(false);
		expect(wantsTrain('')).toBe(false);
		expect(wantsTrain('?mode=relax')).toBe(false);
		expect(wantsTrain('?train')).toBe(true);

		// the door of the three.js part: no update, so nothing is ever asked for
		(global as any).location = {search: '', hash: ''};
		jest.isolateModules(() => {
			jest.doMock('~/app/menu/menuState', () => ({default: {open: false, mode: 'relax'}}));
			expect(require('~/app/three/train').default({})).toEqual({});
		});
		delete (global as any).location;
	});

	test('the height goes straight through a hill and is level at a station', () => {
		const count = Math.floor((line.to - line.from) / ProfileStep) + 1;
		const [from, to] = line.tunnels[0];
		const land = Array.from({length: count}, (_, i) => {
			const d = line.from + i * ProfileStep;

			return d > from && d < to ? 40 : 3;
		});
		const profile = buildProfile(line, land, 0.5, 40);

		for (const d of [13075, from, (from + to) / 2, to, 16000]) {
			expect(profile.at(d)).toBeCloseTo(3.5, 1);
		}

		// what is not known yet takes after its neighbours
		expect(buildProfile(line, land.map((h, i) => i > 50 ? null : h), 0, 40).at(19000)).toBeCloseTo(3, 1);
	});

	test('the keys: the other way than it rolls brakes first', () => {
		expect(getTrainInput(1, false, 0)).toEqual({go: true, brake: false, reverse: false});
		expect(getTrainInput(-1, false, 10)).toEqual({go: false, brake: true, reverse: false});
		expect(getTrainInput(-1, false, 0)).toEqual({go: false, brake: false, reverse: true});
		expect(getTrainInput(1, false, -3)).toEqual({go: false, brake: true, reverse: false});
		expect(getTrainInput(1, true, 3).brake).toBe(true);
	});

	test('from the platform of 關渡 to that of 淡水: in, drive, brake, out onto the platform', () => {
		const train = new TrainLine(THREE, line, TrainConfig);
		train.refresh(flat);

		const at = train.placeCar(0);
		const beside = [at.x + Math.cos(at.heading) * 2.2, at.z - Math.sin(at.heading) * 2.2];
		expect(train.station).toBe('關渡站');
		expect(train.isBeside(beside[0], beside[1], at.y + 1)).toBe(true);
		expect(train.isBeside(beside[0] + 30, beside[1] + 30, at.y)).toBe(false);

		const seconds = drive(train, t => t.middle > line.stations[3].distance - 100, 1);
		drive(train, t => t.state.speed < 0.1, -1);
		expect(train.station).toBe('淡水站');
		expect(train.state.speed).toBeLessThan(0.5);
		// 6 km at 60 km/h
		expect(seconds).toBeGreaterThan(300);
		expect(seconds).toBeLessThan(500);

		train.moveTo(line.stations[3].distance + train.length / 2);
		const spot = train.exitSpot(() => true);
		expect(spot).not.toBeNull();
		expect(line.platforms.some(p => isInside(spot.x, spot.z, p.corners))).toBe(true);
		expect(train.floor(spot.x, spot.z, spot.y)).toBeCloseTo(spot.y, 5);

		// back the other way
		drive(train, t => t.middle < 19000, -1);
		expect(train.state.speed).toBeLessThan(0);
	});

	test('it stops at the ends of the line', () => {
		const train = new TrainLine(THREE, line, TrainConfig);
		drive(train, t => t.state.held, 1);
		expect(train.state.distance).toBeLessThanOrEqual(line.to);
		expect(train.state.distance).toBeGreaterThan(line.to - 5);
	});

	// real land rises just outside the mouths, and the track that goes straight under it was buried (#1163)
	describe('before the mouths of the tunnel', () => {
		const [a, b] = line.mouths[0];
		/** 8 m of hill from 20 m outside each mouth on, over the tunnel too */
		const rise = (d: number): number => 2 + 8 * Math.max(0, Math.min(1, (Math.min(d - (a - 90), b + 90 - d)) / 60));
		/** d and the meters beside the path at a place */
		const beside = new Alignment(line.path, 150);
		const land = (x: number, z: number): number => {
			const at = beside.find(x, z);

			return at ? rise(at.d) : 2;
		};
		let train: TrainLine;
		let cut: GroundCut;

		beforeAll(() => {
			train = new TrainLine(THREE, line, TrainConfig);
			train.refresh(land);
			cut = train.getGroundCut({x: 0, y: 0}, 1).cut;
		});

		const place = (d: number, right: number): [number, number] => {
			const i = line.path.findIndex(row => row[0] > d);
			const [[from, ax, az], [to, bx, bz]] = [line.path[i - 1], line.path[i]];
			const [share, length] = [(d - from) / (to - from), Math.hypot(bx - ax, bz - az)];

			return [ax + (bx - ax) * share - (bz - az) / length * right, az + (bz - az) * share + (bx - ax) / length * right];
		};

		const rings: Map<string, Float32Array> = new Map();

		/** The height the ground is drawn with at a place, from a ring of the given fineness around it */
		const drawn = (x: number, z: number, level: number, isCut: boolean): number => {
			const cell = CellSize / LevelSquares[level];
			// a ring covers much more than one place: filled once every 32 squares
			const [originX, originZ] = [x, z].map(v => Math.round(v / cell / 32) * 32 - RingCells / 2);
			const key = `${level},${originX},${originZ},${isCut}`;

			if (!rings.has(key)) {
				const ring = new Float32Array(RingCorners ** 2 * 4);

				fillFineRing(ring, 0, level, originX, originZ, (i, j) => land(i * CellSize, j * CellSize), () => null);

				if (isCut) {
					cutRing(ring, 0, originX, originZ, cell, level + 1 < FineRings, cut);
				}

				rings.set(key, ring);
			}

			const out = rings.get(key);

			const [u, v] = [x / cell - originX, z / cell - originZ];
			const [i, j] = [Math.floor(u), Math.floor(v)];

			// never higher than the highest corner of its square
			return Math.max(...[0, 1, RingCorners, RingCorners + 1].map(k => out[(j * RingCorners + i + k) * 4]));
		};

		/** Where a train goes: both sides of the path and of the track beside it */
		const under = [-7, -5.4, -2.8, -1.3, 0, 1.3];

		test('uncut the hill lies over the track; cut, the ground is under it all the way to the mouths', () => {
			const rail = (d: number): number => train.base(d);

			const bad: string[] = [];

			for (const [mouth, way] of [[a, -1], [b, 1]]) {
				expect(drawn(...place(mouth + way * 5, 0), 0, false)).toBeGreaterThan(rail(mouth + way * 5) + 0.5);

				for (let away = 0; away <= 150; away += 10) {
					for (const right of under) {
						for (let level = 0; level < FineRings; level++) {
							const over = drawn(...place(mouth + way * away, right), level, true) - rail(mouth + way * away);

							if (over >= 0) {
								bad.push(`mouth ${mouth} away ${away} right ${right} level ${level} over ${over.toFixed(3)} base ${rail(mouth + way * away).toFixed(2)}`);
							}
						}
					}
				}
			}

			expect(bad).toEqual([]);
		});

		test('the hill over the tunnel, and the land well beside, stay', () => {
			const middle = place((a + b) / 2, 0);
			expect(drawn(...middle, 0, true)).toBeCloseTo(drawn(...middle, 0, false), 4);
			expect(cut.top(...place(a + 8, 0), 2.4)).toBe(Infinity);

			const aside = place(a - 30, 40);
			expect(drawn(...aside, 0, true)).toBeCloseTo(drawn(...aside, 0, false), 4);
		});

		test('the coarser shape a ring takes at its edge is cut as well', () => {
			const cell = CellSize / LevelSquares[0];
			const [x, z] = place(a - 30, 0);
			const [originX, originZ] = [x, z].map(v => Math.round(v / cell / 2) * 2 - RingCells / 2);
			const out = new Float32Array(RingCorners ** 2 * 4);

			fillFineRing(out, 0, 0, originX, originZ, (i, j) => land(i * CellSize, j * CellSize), () => null);
			cutRing(out, 0, originX, originZ, cell, true, cut);

			const at = (Math.floor(z / cell - originZ) * RingCorners + Math.floor(x / cell - originX)) * 4;
			expect(out[at + 1]).toBeLessThan(train.base(a - 30));
		});

		test('nothing grows on the track', () => {
			expect(cut.isCleared(...place(15000, -2.8))).toBe(true);
			expect(cut.isCleared(...place(15000, 20))).toBe(false);
		});

		test('nothing is dug by land that has not come', () => {
			const fresh = new TrainLine(THREE, line, TrainConfig);

			expect(fresh.getGroundCut({x: 0, y: 0}, 1).cut.top(...place(a - 30, 0), 2.4)).toBe(Infinity);
		});

		test('flat land keeps its shape', () => {
			const level = new TrainLine(THREE, line, TrainConfig);
			level.refresh(flat);

			// no deeper than a hand's width under it
			expect(level.getGroundCut({x: 0, y: 0}, 1).cut.top(...place(a - 30, 0), 2.4)).toBeGreaterThan(2 - 0.15);
		});
	});

	test('the map\'s rail is left out along the line only, and only where the train is driven', () => {
		const origin = MathUtils.degrees2meters(line.origin.lat, line.origin.lon);
		const scale = MathUtils.getMercatorScaleFactor(line.origin.lat);
		const [, north, east] = line.path[300];
		const [, nextNorth, nextEast] = line.path[340];
		const length = Math.hypot(nextNorth - north, nextEast - east);
		const [u, v] = [(nextNorth - north) / length, (nextEast - east) / length];
		const node = (along: number, right: number): any => ({
			type: 'node', x: origin.x + (north + u * along - v * right) * scale, y: origin.y + (east + v * along + u * right) * scale
		});
		const way = (pathType: string, ...nodes: any[]): any => ({type: 'polyline', descriptor: {type: 'path', pathType}, nodes});
		const beside = way('railway', node(0, -5), node(60, -5));
		const crossing = way('railway', node(30, -40), node(30, 40));
		const farther = way('railway', node(0, 30), node(60, 30));
		const road = way('roadway', node(0, 0), node(60, 0));
		const left = leaveOutRail([beside, crossing, farther, road], getLineRail(line));

		expect(left).toHaveLength(3);
		expect(left[0]).toBe(crossing);
		expect(left[1]).toBe(farther);
		expect(left[2]).toBe(road);

		// a way that leaves the line keeps what is away from it
		const [kept, ...rest] = leaveOutRail([way('railway', node(0, -2), node(60, -2), node(120, 60))], getLineRail(line));
		expect(rest).toHaveLength(0);
		expect(kept.nodes[0].x).not.toBeCloseTo(node(0, -2).x, 0);
		expect(kept.nodes[kept.nodes.length - 1]).toEqual(node(120, 60));

		expect(getGameParams(false).hooks.isReplacedRail).toBeUndefined();
		expect(getGameParams(false, true).hooks.isReplacedRail).toBeUndefined();
		expect(getGameParams(false, true, line).hooks.isReplacedRail).toBeDefined();
	});
});
