import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import carryPassenger from "~/app/world/train/passenger";
import TrainLine from "~/app/world/train/TrainLine";
import TrainSounds, {getLoudness} from "~/app/world/train/TrainSounds";
import {LineData, TrainConfig} from "~/lib/scenery/train";
import {joinParts, Lamps, splitBogie, splitCar} from "~/lib/scenery/trainCar";
import TrainDoors, {ClosedAfter} from "~/lib/scenery/trainDoors";
import {Alignment} from "~/lib/scenery/trainGround";
import {findSwitches} from "~/lib/scenery/trainSegments";
import type {Ride} from "~/app/controls/FreeControlsNavigator";

jest.mock('~/app/world/ModelLibrary', () => ({__esModule: true, default: {loadRemote: async (): Promise<ArrayBuffer> => new ArrayBuffer(0)}}));

// The real cars of the scenery train (#1327)

const Resources = path.join(__dirname, '../../../resources');
const line: LineData = JSON.parse(fs.readFileSync(path.join(Resources, 'train/line.json'), 'utf8'));
const THREE = require('three');
const read = (name: string): GLBGeometry => {
	const data = fs.readFileSync(path.join(Resources, `library/metro_${name}.glb`));

	return parseGLB(data.buffer.slice(data.byteOffset, data.byteOffset + data.length) as ArrayBuffer);
};
const getTrain = (start: string): TrainLine => {
	const train = new TrainLine(THREE, line, TrainConfig, start);
	train.refresh(() => 2);

	return train;
};
const pen = new Proxy({}, {get: () => (): object => ({width: 0, addColorStop: (): void => undefined}), set: (): boolean => true});

beforeAll(() => {
	(global as any).document = {createElement: (): object => ({getContext: (): object => pen})};
});
afterAll(() => {
	delete (global as any).document;
});

describe('the model and the numbers of the game are of one car', () => {
	const head = read('head');

	test('its size, its doors, its bogies and the views', () => {
		const train = getTrain('石牌站');
		const {doors, width, spacing, length, coupling} = TrainConfig;

		expect(head.sockets.door_left.map(at => at[2])).toEqual(doors);
		expect(head.sockets.door_left[0][0] * 2).toBeCloseTo(width, 5);
		expect(head.sockets.bogie_f[0][2] * 2).toBe(spacing);
		expect(-head.sockets.coupling_r[0][2] * 2).toBeCloseTo(length + coupling, 5);

		// what stands in until the file is there is near what it says
		for (const name of [TrainConfig.seat, TrainConfig.front]) {
			train.sockets[name].flat().forEach((value, i) => expect(value).toBeCloseTo(head.sockets[name].flat()[i], 2));
		}

		expect(Object.keys(head.slides).sort()).toEqual(['doors_left_f', 'doors_left_r', 'doors_right_f', 'doors_right_r']);
	});

	test('a car falls into two shapes, and nothing of it is lost', () => {
		for (const name of ['head', 'head_mid', 'head_far', 'middle', 'middle_mid', 'middle_far', 'head_cabin', 'head_cabin_mid', 'middle_cabin_mid']) {
			const model = read(name);
			const {solid, glass, pictured} = splitCar(model);
			const bogies = model.parts.filter(({node}) => /^bogie_/.test(node)).reduce((sum, {count}) => sum + count, 0);

			expect(solid.index.length + (glass?.index.length ?? 0) + pictured.reduce((sum, {count}) => sum + count, 0) + bogies).toBe(model.indices.length);
			expect(pictured.length).toBe(name.includes('cabin') ? 2 : 0);
			expect(solid.tone.every(Number.isFinite)).toBe(true);
		}

		const {solid, glass} = splitCar(head);
		const looks = (shape: typeof solid, k: number): number[] => [...new Set(Array.from(shape.look).filter((_, i) => i % 4 === k).map(v => Math.round(v * 100) / 100))].sort((a, b) => a - b);

		// left and right out of the wall, forwards and backwards along it
		expect(looks(solid, 0)).toEqual([-0.05, 0, 0.05]);
		expect(looks(glass, 1)).toEqual([-0.73, 0, 0.73]);
		expect(looks(solid, 3)).toEqual([0, Lamps.HeadLamp, Lamps.TailLamp]);
	});

	test('the bogie turns about its own middle and the axles about theirs', () => {
		for (const name of ['head', 'head_mid']) {
			const {frame, axle, axles} = splitBogie(read(name));
			const middle = (values: Float32Array, k: number): number => {
				const own = Array.from(values).filter((_, i) => i % 3 === k);

				return (Math.min(...own) + Math.max(...own)) / 2;
			};

			expect(axles.map(at => at.map(v => Math.round(v * 100) / 100))).toEqual([[0, 0.43, 1.1], [0, 0.43, -1.1]]);
			[0, 1, 2].forEach(k => expect(middle(axle.position, k)).toBeCloseTo(0, 1));
			expect(middle(frame.position, 2)).toBeCloseTo(0, 1);
		}
	});
});

describe('the doors', () => {
	test.each(line.stations.map(({name}) => name))('at %s all of one side stand at the platform', name => {
		const train = getTrain(name);
		const side = train.getPlatformSide();

		expect(side).not.toBeNull();
		expect(train.getDoorways(side)).toHaveLength(9);

		// an open leaf stands out of the wall and does not touch the edge
		train.getDoorways(side, 0.06).forEach(({x, z, y}) => expect(train.floor(x, z, y)).toBeNull());
		// nothing to step onto on the other side
		train.getDoorways(-side as 1 | -1, 0.7).forEach(({x, z, y}) => expect(train.floor(x, z, y)).toBeNull());

		// the same after the train has turned round
		const before = train.getDoorways(side);
		train.turnRound();
		expect(train.getPlatformSide()).toBe(side);
		train.getDoorways(side).forEach(({x, z}, i) => expect(Math.hypot(x - before[i].x, z - before[i].z)).toBeLessThan(0.05));
	});

	test('open on that side at a stop, shut before it goes, and stay shut on the way', () => {
		const train = getTrain('關渡站');
		const inner = {
			state: {x: 0, z: 0, heading: 0, speed: 0}, spec: {lean: 0}, scale: 1, depth: () => 0,
			move: ({throttle, handbrake}: {throttle: number; handbrake: boolean}, seconds: number) => train.step(throttle, handbrake, seconds)
		} as unknown as Ride;
		const handle = carryPassenger({board: () => inner, canLeave: true, exit: () => null, words: ''}, train, () => false);

		// it waits with its doors open
		for (let i = 0; i < 30; i++) train.moveDoors(0.1);
		expect(train.doors.open).toBe(1);
		expect(train.doors.side).toBe(-1);

		const ride = handle.board(0, 0, 0);
		let opened = 0;

		for (let i = 0; i < 9000 && opened < 2; i++) {
			ride.move({throttle: 0, steer: 0, handbrake: false}, 0.05);
			const was = train.doors.opened;
			train.moveDoors(0.05);
			opened += train.doors.opened - was;

			if (Math.abs(train.state.speed) > 0.01) {
				expect(train.doors.isShut).toBe(true);
			}
		}

		// 竹圍 and 紅樹林
		expect(opened).toBe(2);
		expect(Math.abs(train.middle - line.stations.find(({name}) => name === '紅樹林站').distance)).toBeLessThan(0.4);
	});

	test('a leaf comes out of the wall first and never jumps', () => {
		const doors = new TrainDoors();
		let last = 0;

		for (let i = 0; i < 40; i++) {
			doors.step(1, 0.05);
			expect(doors.open).toBeGreaterThanOrEqual(last);
			expect(doors.open - last).toBeLessThan(0.1);
			expect(doors.leaf.along > 0 && doors.leaf.out < 1).toBe(false);
			last = doors.open;
		}

		expect(last).toBe(1);

		for (let i = 0; i <= ClosedAfter / 0.05 + 1; i++) {
			doors.step(null, 0.05);
			expect(last - doors.open).toBeLessThan(0.1);
			last = doors.open;
		}

		expect(doors.isShut).toBe(true);
		expect([doors.opened, doors.closed]).toEqual([1, 1]);
	});
});

describe('in the bends', () => {
	const train = getTrain('民權西路站');
	const half = TrainConfig.width / 2;
	const corner = ({x, z, heading}: {x: number; z: number; heading: number}, left: number, ahead: number): number[] =>
		[x + Math.cos(heading) * left + Math.sin(heading) * ahead, z - Math.sin(heading) * left + Math.cos(heading) * ahead];

	test('no car touches the next, and the bogies follow the track without leaving their place', () => {
		let [closest, sharpest] = [Infinity, 0];

		for (let d = 130; d < line.to - 1; d += 7) {
			train.moveTo(d);
			const bodies = [0, 1, 2].map(car => train.placeBody(car));

			for (let car = 0; car < 2; car++) {
				for (const left of [-half, half]) {
					// how far the corner of the one behind lies before the back wall of the one ahead
					const [x, z] = corner(bodies[car + 1], left, TrainConfig.length / 2);
					const {x: ax, z: az, heading} = bodies[car];
					const ahead = (x - ax) * Math.sin(heading) + (z - az) * Math.cos(heading);
					closest = Math.min(closest, -TrainConfig.length / 2 - ahead);
				}
			}

			bodies.forEach(({heading, bogies}) => bogies.forEach(one => sharpest = Math.max(sharpest, Math.abs(Math.sin(one - heading)))));
		}

		expect(closest).toBeGreaterThan(0.2);
		// 1.1 m from the middle to an axle: the wheels stay under the floor
		expect(sharpest).toBeLessThan(0.12);
		expect(sharpest).toBeGreaterThan(0.01);
	});

	test('no wall of it goes into a platform', () => {
		for (const {distance} of line.stations) {
			for (let d = Math.max(75, distance - 90); d < Math.min(line.to - 1, distance + 130); d += 5) {
				train.moveTo(d);

				for (let car = 0; car < 3; car++) {
					const body = train.placeBody(car);

					for (const ahead of [-11.75, -7.4, 0, 7.4, 11.75]) {
						for (const left of [-half, half]) {
							const [x, z] = corner(body, left, ahead);
							expect(train.floor(x, z, body.y)).toBeNull();
						}
					}
				}
			}
		}
	});
});

describe('what is heard', () => {
	test('a clack at the switches: near the stations that have some, none on the open line', () => {
		const alignment = new Alignment(line.path, 30);
		const found = line.segments.flatMap(segment => {
			const bytes = zlib.gunzipSync(fs.readFileSync(path.join(Resources, 'train', segment.file)));
			const rows = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));

			return segment.chunks.flatMap(chunk => findSwitches(chunk, rows, segment.base, alignment));
		});

		expect(found.length).toBeGreaterThan(8);
		expect(found.length).toBeLessThan(40);
		expect(found.some(d => d > 15250 && d < 15550)).toBe(true);
		expect(found.filter(d => d > 13500 && d < 15000)).toEqual([]);
	});

	test('softer from afar, with the speed, and dull inside while the doors are shut', () => {
		expect(getLoudness(0)).toBe(1);
		expect(getLoudness(14)).toBeCloseTo(0.5, 5);
		expect(getLoudness(300)).toBe(0);

		const set: Record<string, number> = {};
		const muffled: number[] = [];
		const param = (name: string): object => ({setTargetAtTime: (value: number): void => {
			set[name] = value;
		}});
		const node = (name: string): any => ({gain: param(`${name} gain`), frequency: param(name), connect: (to: object): object => to, disconnect: (): void => undefined});
		let gains = 0;
		const context = {currentTime: 0, createBiquadFilter: (): object => node('wall'), createGain: (): object => node(`${gains++}`), decodeAudioData: async (): Promise<object> => ({})};
		const sounds = new TrainSounds(() => ({context, direct: {}, out: {}, quiet: false, muffle: (k: number) => muffled.push(k)}) as any);
		const train = {state: {speed: 16, distance: 100}, spec: {}, doors: {opened: 0, closed: 0, isShut: true}, facing: 1} as any;
		jest.spyOn(console, 'error').mockImplementation(() => undefined);

		sounds.update(train, {isAboard: false, away: 20}, [], 0.1);
		expect(set.wall).toBeGreaterThan(10000);
		expect(set['0 gain']).toBeCloseTo(getLoudness(20), 5);
		sounds.update(train, {isAboard: true, away: 0}, [], 0.1);
		expect(set.wall).toBeLessThan(1500);
		expect(set['0 gain']).toBe(1);
		train.doors.isShut = false;
		sounds.update(train, {isAboard: true, away: 0}, [], 0.1);
		expect(set.wall).toBeGreaterThan(10000);
		sounds.update(train, {isAboard: false, away: 2}, [], 0.1);
		expect(muffled).toEqual([0.3, 0]);
	});
});

test('parts of one model can be joined alone', () => {
	const model = read('gangway');
	const names = ['half_f', 'half_r', 'sleeve'];

	expect(names.map(name => joinParts(model, model.parts.filter(({node}) => node === name)).index.length).reduce((a, b) => a + b))
		.toBe(model.indices.length);
});
