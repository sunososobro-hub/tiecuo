import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import {buildProfile, getLineTown, getTrainInput, isInside, isOnStation, LineData, ProfileStep, TrainConfig, wantsTrain} from "~/lib/scenery/train";
import TrainLine from "~/app/world/train/TrainLine";
import TrainSegments, {findChunk, getSpeedLimit, unpackShape} from "~/lib/scenery/trainSegments";
import {getTrainStart, TrainSegment} from "~/lib/scenery/train";
import {Alignment} from "~/lib/scenery/trainGround";
import {cutRing, fillFineRing, FineRings, GroundCut, RingCells, RingCorners} from "~/app/three/ringGrid";
import {CellSize, LevelSquares} from "~/lib/earthworks/grid";
import leaveOutRail from "~/lib/tile-processing/tile3d/railAside";
import {getGameParams} from "~/app/world/worker/gameHooks";
import {getLineRail} from "~/lib/scenery/train";
import MathUtils from "~/lib/math/MathUtils";
import type {BridgeSegment} from "../../../../mapmoor/bridges";
import clearDecks from "~/app/world/train/clearDecks";
import getMapmoor, {whenMapmoor} from "~/lib/mapmoor";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import {finish} from "~/lib/steps";
import {isInCorridor} from "~/lib/scenery/trainGround";

const Root = path.join(__dirname, '../../../..');
const line: LineData = JSON.parse(fs.readFileSync(path.join(Root, 'src/resources/train/line.json'), 'utf8'));
const THREE = require('three');
const flat = (): number => 2;

const readRows = (file: string): Int16Array => {
	const data = zlib.gunzipSync(fs.readFileSync(path.join(Root, 'src/resources/train', file)));

	return new Int16Array(data.buffer, data.byteOffset, data.length / 2);
};
/** Every run of vertices of the line: of which material (-1: the middle of a track), in meters from the origin, and d of each */
const runs = line.segments.flatMap(segment => {
	const rows = readRows(segment.file);

	return segment.chunks.flatMap(chunk => [...chunk.groups, ...chunk.tracks.map(([, first, count]) => [-1, first, count])].map(([key, first, count]) => {
		const {shape, along} = unpackShape(rows, first, count, segment.base);

		for (let i = 0; i < count; i++) {
			shape[i * 3] += chunk.x;
			shape[i * 3 + 2] += chunk.z;
		}

		return {segment, chunk, key, shape, along};
	}));
});
const station = (name: string): {name: string; distance: number} => line.stations.find(s => s.name === name);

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
			'scene.txt': 73, '民權西路站.txt': 951, '圓山站.txt': 123, '劍潭站.txt': 993, '士林站.txt': 123, '芝山站.txt': 137,
			'明德站.txt': 131, '石牌站.txt': 128, '唭哩岸站.txt': 126, '奇岩站_校正.txt': 126,
			'北投機廠立體交叉.txt': 475, '北投站.txt': 264, '山_關渡.txt': 110, '復興崗站.txt': 232, '忠義站.txt': 247,
			'淡水站.txt': 171, '竹圍站.txt': 504, '竹圍站天橋.txt': 185, '紅樹林站.txt': 495, '路基_北投至淡水.txt': 1798,
			'軌旁_北投至淡水.txt': 866, '近軌_民權西路至淡水_校正.txt': 8260, '道岔橋面.txt': 266, '關渡站.txt': 251,
			'高架橋_民權西路至北投_校正.txt': 3991
		});
		expect(line.trackLength).toBeCloseTo(19306.2, 0);
		expect(line.stations.map(s => s.name)).toEqual([
			'民權西路站', '圓山站', '劍潭站', '士林站', '芝山站', '明德站', '石牌站', '唭哩岸站', '奇岩站', '北投站', '復興崗站', '忠義站', '關渡站', '竹圍站', '紅樹林站', '淡水站'
		]);
		// the one the line begins in has no mouth there
		expect(line.tunnels).toEqual([[0, 395.9], [13305.4, 13490.7]]);
		expect(line.mouths).toEqual([[0, 395.9], [13341.4, 13460.7]]);

		for (const segment of line.segments) {
			expect(readRows(segment.file).length).toBe(segment.vertices * 4);
		}

		expect(line.segments.reduce((sum, s) => sum + s.vertices, 0)).toBe(line.vertices);
		expect(fs.readdirSync(path.join(Root, 'src/resources/train')).sort())
			.toEqual(['line.json', ...line.segments.map(s => s.file)].sort());
	});

	// 19307 m of line in quarter meters do not fit 16 bits from one start: counted from each segment's own, never cut off
	test('no distance is cut off, over the whole length to 19307', () => {
		expect(line.to).toBeGreaterThan(19306);
		expect((line.to - line.from) * 4).toBeGreaterThan(0x7fff);
		const beside = new Alignment(line.path, 150);
		let [most, least, off] = [0, Infinity, 0];

		for (const {segment, shape, along} of runs) {
			for (let i = 0; i < along.length; i++) {
				most = Math.max(most, along[i]);
				least = Math.min(least, along[i]);

				// a vertex whose d had been cut short would lie far from the place of the line it says
				if (i % 7 === 0) {
					const at = beside.find(shape[i * 3], shape[i * 3 + 2]);
					off += at && Math.abs(at.d - along[i]) > 100 ? 1 : 0;
				}

				// a long shape goes with the segment its middle is in
				expect(along[i] > segment.from - 250 && along[i] < segment.to + 250).toBe(true);
			}
		}

		expect(least).toBeLessThan(line.from + 10);
		expect(most).toBeGreaterThan(19250);
		expect(off).toBe(0);
	});

	test('the segments follow on one another, 1 to 2 km each, and the rails run on over every joint', () => {
		expect(line.segments[0].from).toBe(line.from);
		expect(line.segments[line.segments.length - 1].to).toBe(line.to);

		line.segments.forEach((segment, i) => {
			expect(segment.to - segment.from).toBeGreaterThanOrEqual(700);
			expect(segment.to - segment.from).toBeLessThanOrEqual(2100);

			if (i) {
				expect(segment.from).toBe(line.segments[i - 1].to);
			}
		});

		const rails = runs.filter(r => r.key === -1);
		const ends = (segment: TrainSegment, joint: number): number[][] => rails.filter(r => r.segment === segment).flatMap(
			({shape, along}) => Array.from(along).map((d, i) => [shape[i * 3], shape[i * 3 + 1], shape[i * 3 + 2], d])
				.filter(([, , , d]) => Math.abs(d - joint) < 25)
		);

		for (let i = 1; i < line.segments.length; i++) {
			const joint = line.segments[i].from;
			const [before, after] = [ends(line.segments[i - 1], joint), ends(line.segments[i], joint)];
			// the two rails of the track driven, each goes on in the next file from where it ended
			const shared = before.filter(a => after.some(b => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.05));

			expect(shared.length).toBeGreaterThanOrEqual(2);
		}
	});

	test('each station has its platforms and shapes', () => {
		const near = line.stations.map(({distance}) => runs.filter(r => r.key !== -1)
			.reduce((sum, {along}) => sum + along.filter(d => Math.abs(d - distance) < 120).length, 0));

		for (const count of near) {
			expect(count).toBeGreaterThan(5000);
		}

		expect(line.stations.map(({distance}) => line.platforms.filter(p => Math.abs(p.d - distance) < 120).length))
			.toEqual([8, 1, 7, 1, 1, 3, 2, 1, 1, 3, 4, 4, 4, 31, 26, 5]);
	});

	test('?train=<station> begins on that platform, a bare ?train at 關渡', () => {
		expect(getTrainStart('?train').name).toBe('關渡站');
		expect(getTrainStart('?train=nowhere').name).toBe('關渡站');
		expect(getTrainStart('?train=constructor').name).toBe('關渡站');
		expect(getTrainStart('?train=beitou').name).toBe('北投站');
		expect(Object.values(TrainConfig.starts).map(s => s.name)).toEqual(line.stations.map(s => s.name));

		const origin = MathUtils.degrees2meters(line.origin.lat, line.origin.lon);
		const scale = MathUtils.getMercatorScaleFactor(line.origin.lat);

		for (const {name, lat, lon} of Object.values(TrainConfig.starts)) {
			const train = new TrainLine(THREE, line, TrainConfig, name);
			train.refresh(flat);
			const {x, y} = MathUtils.degrees2meters(lat, lon);
			const [north, east] = [(x - origin.x) / scale, (y - origin.y) / scale];
			const top = train.floor(north, east, Infinity);

			expect(train.station).toBe(name);
			expect(top).not.toBeNull();
			expect(train.isBeside(north, east, top)).toBe(true);
			expect(isOnStation(x, y)).toBe(true);
		}
	});

	test('only the segments near are fetched, and let go far behind; a file that fails is asked for again', async () => {
		const asked: string[] = [];
		const dropped: string[] = [];
		let isDown = true;
		const segments = new TrainSegments<string>(line.segments, file => {
			asked.push(file);

			return isDown ? Promise.reject(new Error('down')) : Promise.resolve(readRows(file));
		}, segment => segment.file, file => dropped.push(file), 1200, 2000);
		const where = (name: string): [number, number] => {
			const row = line.path.find(p => p[0] >= station(name).distance);

			return [row[1], row[2]];
		};
		const wait = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
		const quiet = console.error;
		console.error = (): void => undefined;

		segments.update(...where('關渡站'), 0);
		await wait();
		console.error = quiet;
		const first = [...asked];
		expect(segments.all).toHaveLength(0);
		segments.update(...where('關渡站'), 1);
		expect(asked).toHaveLength(first.length);

		isDown = false;
		segments.update(...where('關渡站'), 5);
		await wait();
		expect(first.length).toBeLessThanOrEqual(3);
		expect(segments.all.sort()).toEqual([...first].sort());
		expect(segments.get(findChunk(line, station('關渡站').distance).segment)).not.toBeNull();
		expect(segments.get(findChunk(line, station('北投站').distance).segment)).toBeNull();

		segments.update(...where('北投站'), 1);
		await wait();
		expect(segments.get(findChunk(line, station('北投站').distance).segment)).not.toBeNull();
		expect(dropped.length).toBeGreaterThan(0);
		expect(segments.get(findChunk(line, station('關渡站').distance).segment)).toBeNull();

		// what is downloaded to begin with, at any station, stays under 0.65 MB
		for (const name of line.stations.map(s => s.name)) {
			const [x, z] = where(name);
			const bytes = line.segments.filter(s => s.chunks.some(c => Math.hypot(c.x - x, c.z - z) < 1200))
				.reduce((sum, s) => sum + fs.statSync(path.join(Root, 'src/resources/train', s.file)).size, 0);

			// line.json goes over the wire packed, the .gz files are what they are
			expect(bytes + zlib.gzipSync(fs.readFileSync(path.join(Root, 'src/resources/train/line.json'))).length).toBeLessThan(650000);
		}
	});

	test('no driving onto track that has not come', () => {
		expect(getSpeedLimit(false, true, 16, 5)).toBe(0);
		expect(getSpeedLimit(true, false, 16, 5)).toBe(5);
		expect(getSpeedLimit(true, true, 16, 5)).toBe(16);
	});

	// two hills over two tunnels: the far one whose land has not come must not leave the near one buried
	test('each tunnel is cut by its own land', () => {
		const two: LineData = {...line, tunnels: [[11000, 11200], [15800, 16000]], mouths: [[11030, 11170], [15830, 15970]]};
		const beside = new Alignment(two.path, 300);
		const inHill = (d: number): boolean => two.mouths.some(([a, b]) => d > a - 30 && d < b + 30);
		const place = (d: number): [number, number] => {
			const row = two.path.find(p => p[0] >= d);

			return [row[1], row[2]];
		};
		const near = (x: number, z: number): number | null => {
			const at = beside.find(x, z);

			return at && at.d > 13000 ? null : at && inHill(at.d) ? 10 : 2;
		};
		const train = new TrainLine(THREE, two, TrainConfig);
		train.refresh(near);
		const {cut} = train.getGroundCut({x: 0, y: 0}, 1);

		expect(cut.top(...place(11020), 2.4)).toBeLessThan(6);
		expect(cut.top(...place(15820), 2.4)).toBe(Infinity);

		train.refresh(() => 2);
		const all = train.getGroundCut({x: 0, y: 0}, 1).cut;
		expect(all.top(...place(11020), 2.4)).toBeLessThan(6);
		expect(all.top(...place(15820), 2.4)).toBeLessThan(6);
	});

	// on the viaduct before 淡水 the ballast and the slab were both there, centimetres apart: dark and light by turns
	test('where a slab lies, no ballast is drawn with it', () => {
		const ballast = line.materials.findIndex(m => m.key === 'ballast');
		let [viaduct, before] = [0, 0];

		for (const {key, along} of runs) {
			for (let i = 0; key === ballast && i < along.length; i++) {
				viaduct += along[i] > 18800 && along[i] < 19150 ? 1 : 0;
				before += along[i] > 18300 && along[i] < 18600 ? 1 : 0;
			}
		}

		expect(viaduct).toBeLessThan(100);
		expect(before).toBeGreaterThan(1000);
	});

	// where the ballast track ends and the slab begins: what is left of the ballast there must not lie in the slab's face
	test('no ballast shows through the slab where it begins', () => {
		// triangles of one material between two d, in meters
		const between = (key: string, from: number, to: number): number[][][] => runs
			.filter(r => r.key !== -1 && line.materials[r.key].key === key)
			.flatMap(({shape, along}) => {
				const found: number[][][] = [];

				for (let i = 0; i < along.length; i += 3) {
					if (along[i] > from && along[i] < to) {
						found.push([0, 1, 2].map(k => Array.from(shape.slice((i + k) * 3, (i + k) * 3 + 3))));
					}
				}

				return found;
			});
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
		const {lat, lon} = TrainConfig.starts.guandu;
		expect(at(lat, lon)).toBe(true);
		// 60 m west of it, and between two stations
		expect(at(lat, lon - 0.0006)).toBe(false);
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
		const [from, to] = line.tunnels[1];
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

		const tamsui = station('淡水站').distance;
		const seconds = drive(train, t => t.middle > tamsui - 100, 1);
		drive(train, t => t.state.speed < 0.1, -1);
		expect(train.station).toBe('淡水站');
		expect(train.state.speed).toBeLessThan(0.5);
		// 6 km at 60 km/h
		expect(seconds).toBeGreaterThan(300);
		expect(seconds).toBeLessThan(500);

		train.moveTo(tamsui + train.length / 2);
		const spot = train.exitSpot(() => true);
		expect(spot).not.toBeNull();
		expect(line.platforms.some(p => isInside(spot.x, spot.z, p.corners))).toBe(true);
		expect(train.floor(spot.x, spot.z, spot.y)).toBeCloseTo(spot.y, 5);

		// back the other way
		drive(train, t => t.middle < 19000, -1);
		expect(train.state.speed).toBeLessThan(0);
	});

	test('from 北投 to 關渡 and back', () => {
		const train = new TrainLine(THREE, line, TrainConfig, '北投站');
		train.refresh(flat);
		expect(train.station).toBe('北投站');
		drive(train, t => t.middle > station('關渡站').distance - 100, 1);
		drive(train, t => t.state.speed < 0.1, -1);
		expect(train.station).toBe('關渡站');
		drive(train, t => t.middle < station('北投站').distance + 100, -1);
		drive(train, t => t.state.speed > -0.1, 1);
		expect(train.station).toBe('北投站');
	});

	test('it stops at the ends of the line', () => {
		const train = new TrainLine(THREE, line, TrainConfig);
		drive(train, t => t.state.held, 1);
		expect(train.state.distance).toBeLessThanOrEqual(line.to);
		expect(train.state.distance).toBeGreaterThan(line.to - 5);
	});

	// real land rises just outside the mouths, and the track that goes straight under it was buried (#1163)
	describe('before the mouths of the tunnel', () => {
		const [a, b] = line.mouths[1];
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

	// the ground is of one height: the hill under the roof showed through the door frame of each mouth
	test('inside each mouth a dark face, its front out of the tunnel', () => {
		const train = new TrainLine(THREE, line, TrainConfig);
		train.refresh(flat);
		const shades = train.getShades();
		const [[, south], [a, b]] = line.mouths;
		// none at the end of the line
		expect(shades.map(s => s.mouth)).toEqual([south, a, b]);

		shades.forEach(({mouth, corners}, i) => {
			const beside = new Alignment(line.path, 30);
			const points = Array.from({length: 6}, (_, k) => corners.slice(k * 3, k * 3 + 3));
			const [p, q, r] = points;
			const [u, v] = [q.map((c, k) => c - p[k]), r.map((c, k) => c - p[k])];
			const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
			const at = beside.find(p[0], p[2]);
			const outward = i === 1 ? -1 : 1;

			expect((normal[0] * at.north + normal[2] * at.east) * outward).toBeGreaterThan(0);

			for (const [x, y, z] of points) {
				const found = beside.find(x, z);
				// in from the mouth, across the whole opening, from under the rail to over the frame's lintel
				// of the tunnel the line begins in, deep inside where the land covers the roof
				const deep = i === 0 ? train.getCuttings([line.mouths[0]])[0].mouth : mouth;
				expect((found.d - deep) * -outward).toBeCloseTo(TrainConfig.shade.inset, 0);
				expect(found.right).toBeGreaterThan(i === 0 ? -13 : -9);
				expect(found.right).toBeLessThan(i === 0 ? 5 : 4);
				expect(y).toBeLessThan(train.base(mouth) + 7);
			}
		});
	});

	// the line begins under 民權西路: one mouth, nothing south of the start to wait for
	test('the tunnel with one mouth is cut there, by the land that is there', () => {
		const [, mouth] = line.mouths[0];
		const beside = new Alignment(line.path, 150);
		const train = new TrainLine(THREE, line, TrainConfig, '民權西路站');
		// land from the start to 600 m: nothing of the other tunnel
		train.refresh((x, z) => {
			const at = beside.find(x, z);

			return !at || at.d < 600 ? 2 : null;
		});
		const cuttings = train.getCuttings([line.mouths[0]]);
		// the roof stands out of the land: cut in behind the mouth, up to where the land covers it, short of the platform
		expect(cuttings).toHaveLength(1);
		expect(cuttings[0].mouth).toBeLessThan(mouth - 150);
		expect(cuttings[0].mouth).toBeGreaterThan(line.stations[0].distance + 80);
		expect(cuttings[0].open).toBeGreaterThan(mouth);
		const row = line.path.find(p => p[0] >= mouth + 20);
		const {cut} = train.getGroundCut({x: 0, y: 0}, 1);
		expect(cut.top(row[1], row[2], 2.4)).toBeLessThan(train.base(mouth + 20) + row[3]);
		// the street over the station stays, with what grows on it
		const station = line.path.find(p => p[0] >= 90);
		expect(cut.top(station[1], station[2], 2.4)).toBe(Infinity);
		expect(cut.isCleared(station[1], station[2])).toBe(false);
	});

	test('under 民權西路 one gets out onto the platform, below the land', () => {
		const train = new TrainLine(THREE, line, TrainConfig, '民權西路站');
		train.refresh(flat);
		expect(train.station).toBe('民權西路站');
		expect(train.isInTunnel).toBe(true);
		expect(train.canGetOut).toBe(true);
		const spot = train.exitSpot(() => false);
		expect(spot.y).toBeLessThan(flat() - 3);
		expect(train.isUnderground(spot.x, spot.z)).toBe(true);
		expect(train.isBeside(spot.x, spot.z, spot.y)).toBe(true);
		// in the middle of the other tunnel there is nowhere to go
		train.moveTo(13400);
		expect(train.canGetOut).toBe(false);
		const guandu = new TrainLine(THREE, line, TrainConfig);
		guandu.refresh(flat);
		const out = guandu.exitSpot(() => false);
		expect(guandu.isUnderground(out.x, out.z)).toBe(false);
	});

	test('from 民權西路 to 北投 and back', () => {
		const train = new TrainLine(THREE, line, TrainConfig, '民權西路站');
		train.refresh(flat);
		drive(train, t => t.middle > station('北投站').distance - 100, 1);
		drive(train, t => t.state.speed < 0.1, -1);
		expect(train.station).toBe('北投站');
		drive(train, t => t.middle < station('民權西路站').distance + 100, -1);
		drive(train, t => t.state.speed > -0.1, 1);
		expect(train.station).toBe('民權西路站');
	});

	// over the whole line: no house of the map stands where a train goes, and no plant on its track
	test('a house whose walls are in the way of a train is not made, and no plant stands on the track', () => {
		const origin = MathUtils.degrees2meters(line.origin.lat, line.origin.lon);
		const scale = MathUtils.getMercatorScaleFactor(line.origin.lat);
		const town = getLineTown(line);
		/** The place `right` meters beside the path at d, Mercator meters */
		const place = (d: number, right: number): [number, number] => {
			const i = line.path.findIndex(row => row[0] > d);
			const [[from, ax, az], [to, bx, bz]] = [line.path[i - 1], line.path[i]];
			const [share, length] = [(d - from) / (to - from), Math.hypot(bx - ax, bz - az)];
			const north = ax + (bx - ax) * share - (bz - az) / length * right;
			const east = az + (bz - az) * share + (bx - ax) / length * right;

			return [origin.x + north * scale, origin.y + east * scale];
		};
		const house = (d: number, from: number, to: number): number[][] =>
			[place(d - 5, from), place(d + 5, from), place(d + 5, to), place(d - 5, to)];

		// between stations, on either track or over both; also the roof the map has over the mouth by 民權西路
		for (const d of [390, 3200, 12426, 17245, 18902]) {
			expect(town.isCrossed(house(d, -2, 10))).toBe(true);
			expect(town.isCrossed(house(d, -15, -5))).toBe(true);
			expect(town.isCrossed(house(d, -30, 30))).toBe(true);
			expect(town.isCrossed(house(d, 3, 15))).toBe(false);
			expect(town.isCrossed(house(d, -25, -10))).toBe(false);
		}

		// the street over the station under ground
		expect(town.isCrossed(house(200, -30, 30))).toBe(false);
		expect(town.isBare(...place(200, 0))).toBe(false);
		expect(town.isBare(...place(3200, -4))).toBe(true);
		expect(town.isBare(...place(3200, 20))).toBe(false);
		expect(getGameParams(false, true).hooks.isCrossed).toBeUndefined();
		expect(getGameParams(false, true, line).hooks.isCrossed).toBeDefined();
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

	describe('bridges, wires and plants in the way (the line from end to end)', () => {
		const settings = TrainConfig;
		const origin = {x: 0, y: 0};
		const path = new Alignment(line.path, 60);
		const ground = (): number => 0;
		const train = new TrainLine(THREE, line, settings);
		train.refresh(ground);
		const railAt = (d: number): number => train.base(d) + line.path.find(p => p[0] >= d)[3];
		const Rules = {clearance: 5, perLayer: 4, slope: 0.06, minLength: 40};
		beforeAll(async () => {
			await whenMapmoor();
		});
		/** A bridge of `reach` meters to each side of the line at d, built by mapmoor; `steepest` 0: left where it is */
		const build = (d: number, reach: number, steepest: number): BridgeSegment[] => {
			const {getRoadBridges, buildBridgeDecksInSteps} = getMapmoor();
			const i = line.path.findIndex(p => p[0] >= d);
			const [, x, z] = line.path[i];
			const [, px, pz] = line.path[i - 1];
			const [north, east] = [(x - px) / Math.hypot(x - px, z - pz), (z - pz) / Math.hypot(x - px, z - pz)];
			const way: any = {
				nodes: [
					{x: x + east * reach + 5000, y: z - north * reach + 5000}, {x: x - east * reach + 5000, y: z + north * reach + 5000}
				],
				osmReference: {type: 2, id: 1}, descriptor: {type: 'path', pathType: 'roadway', width: 8, bridgeLayer: 1}
			};
			const {pieces} = getRoadBridges({
				map: {bridges: [way], polylines: [way], areas: []}, size: 100000, scale: 1, rules: Rules, materialNumbers: MaterialNumbers
			});
			const decks = finish(buildBridgeDecksInSteps({tiles: [{x: -5000, z: -5000, pieces}], getGround: ground, rules: Rules, scale: 1}));

			return steepest ? clearDecks(decks, train.getUnderpass(origin, 1, 0.74, steepest), Rules.slope, 1, getMapmoor().getBridgeMarks()) : decks;
		};
		/** Lowest top over the bodies of the trains */
		const lowest = (decks: BridgeSegment[]): number => Math.min(...decks.flatMap(s => [0, 0.25, 0.5, 0.75, 1].map(t => {
			const beside = path.find(s.ax + (s.bx - s.ax) * t, s.az + (s.bz - s.az) * t);

			return beside && isInCorridor(beside, settings.body) ? s.ay + (s.by - s.ay) * t : Infinity;
		})));

		test('a bridge across is raised until the train goes under it, and still comes down at its ends', () => {
			const d = 12000;
			const before = build(d, 120, 0);
			const after = build(d, 120, settings.over.steepest);

			expect(lowest(before) - 0.74).toBeLessThan(railAt(d) + settings.over.headroom);
			expect(lowest(after) - 0.74).toBeGreaterThanOrEqual(railAt(d) + settings.over.headroom - 0.05);
			expect(after).toHaveLength(before.length);
			expect(Math.min(...after.map(s => Math.min(s.ay, s.by)))).toBeCloseTo(0, 5);

			for (const s of after) {
				expect(Math.abs(s.by - s.ay) / Math.hypot(s.bx - s.ax, s.bz - s.az)).toBeLessThanOrEqual(settings.over.steepest + 0.001);
			}
		});

		test('one too short to get up is open where the train goes', () => {
			const after = build(12000, 25, settings.over.steepest);

			expect(after.length).toBeGreaterThan(0);
			expect(lowest(after)).toBe(Infinity);
		});

		test('a path beside a road goes up with it', () => {
			const {beside} = getMapmoor().getBridgeMarks();
			const road = build(12000, 120, 0);
			const path = road.map(s => ({...s, flags: beside, half: 1, ax: s.ax + 5, bx: s.bx + 5, az: s.az + 5, bz: s.bz + 5}));
			const under = train.getUnderpass(origin, 1, 0.74, settings.over.steepest);
			const after = clearDecks([...road, ...path], under, Rules.slope, 1, getMapmoor().getBridgeMarks());
			const highest = (flags: boolean): number => Math.max(...after.filter(s => !!(s.flags & beside) === flags).map(s => s.ay));

			expect(highest(true)).toBeGreaterThan(Math.max(...path.map(s => s.ay)) + 0.5);
			expect(Math.abs(highest(true) - highest(false))).toBeLessThan(1);
		});

		test('a bridge under the viaduct stays as it was', () => {
			expect(build(3200, 120, settings.over.steepest)).toEqual(build(3200, 120, 0));
		});

		test('no plant in the walls behind the mouth under 民權西路, the green over the station stays', () => {
			const town = getLineTown({...line, origin: {lat: 0, lon: 0}});
			const isBare = (d: number): boolean => {
				const [, x, z] = line.path.find(p => p[0] >= d);

				return town.isBare(x, z);
			};

			expect([250, 300, 340, 370, 390].map(isBare)).toEqual([true, true, true, true, true]);
			expect(isBare(90)).toBe(false);
		});

		test('no wire across the bodies of the trains; those beside and over a tunnel stay', () => {
			const town = getLineTown({...line, origin: {lat: 0, lon: 0}});
			const wire = (d: number, from: number, to: number): boolean => {
				const i = line.path.findIndex(p => p[0] >= d);
				const [, x, z] = line.path[i];
				const [, px, pz] = line.path[i - 1];
				const [north, east] = [(x - px) / Math.hypot(x - px, z - pz), (z - pz) / Math.hypot(x - px, z - pz)];

				return town.isStrungAcross(x - east * from, z + north * from, x - east * to, z + north * to);
			};

			expect(wire(3200, -20, 20)).toBe(true);
			expect(wire(12000, -3, 3)).toBe(true);
			expect(wire(3200, 12, 40)).toBe(false);
			expect(wire(13400, -20, 20)).toBe(false);
			expect(getGameParams(false, true).hooks.isStrungAcross).toBeUndefined();
			expect(getGameParams(false, true, line).hooks.isStrungAcross).toBeDefined();
		});
	});

	// low land just behind a mouth lay on the track as a heap, seen from inside
	test('low land inside a mouth is cut away, a hill is not', () => {
		const beside = new Alignment(line.path, 30);
		const [a, b] = line.mouths[1];
		const cutBy = (height: number): number[] => {
			const train = new TrainLine(THREE, line, TrainConfig);
			train.refresh((x, z) => {
				const at = beside.find(x, z);

				return at && at.d > a - 5 && at.d < b + 5 ? height : 2;
			});

			return train.getCuttings([line.mouths[1]]).map(c => c.mouth);
		};
		const [east, west] = cutBy(2);

		expect(east - a).toBeGreaterThanOrEqual(20);
		expect(b - west).toBeGreaterThanOrEqual(20);
		expect(east).toBeLessThan(west);
		const hill = cutBy(20);

		expect(hill[0] - a).toBeLessThan(20);
		expect(b - hill[1]).toBeLessThan(20);
	});
});
