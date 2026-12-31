import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import {buildProfile, getTrainInput, isInside, isOnStation, LineData, ProfileStep, TrainConfig, wantsTrain} from "~/lib/scenery/train";
import TrainLine from "~/app/world/train/TrainLine";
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
});
