import * as fs from 'fs';
import * as path from 'path';
import type {Ride} from "~/app/controls/FreeControlsNavigator";
import type {TrainHandle} from "~/app/world/train/TrainHandle";
import carryPassenger from "~/app/world/train/passenger";
import TrainLine from "~/app/world/train/TrainLine";
import MathUtils from "~/lib/math/MathUtils";
import {isInside, LineData, TrainConfig, wantsDriving} from "~/lib/scenery/train";

const line: LineData = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../resources/train/line.json'), 'utf8'));
const THREE = require('three');
const origin = MathUtils.degrees2meters(line.origin.lat, line.origin.lon);
const first = line.stations[0];
const last = line.stations[line.stations.length - 1];

// the car `rail` takes over from the reference paints its own sign; nothing of it is drawn
const pen = new Proxy({}, {get: () => (): object => ({width: 0, addColorStop: (): void => undefined}), set: (): boolean => true});
beforeAll(() => {
	(global as any).document = {createElement: (): object => ({getContext: (): object => pen})};
});
afterAll(() => {
	delete (global as any).document;
});

/** A line with what three/train/line.ts does of the ride, without the map: the train goes by what it is told */
function getOn(start: string): {train: TrainLine; handle: TrainHandle; ride: Ride} {
	const train = new TrainLine(THREE, line, TrainConfig, start);
	train.refresh(() => 2);
	const inner = {
		state: {x: 0, z: 0, heading: 0, speed: 0}, spec: {lean: 0}, scale: 1, depth: () => 0,
		move: ({throttle, handbrake}: {throttle: number; handbrake: boolean}, seconds: number) => train.step(throttle, handbrake, seconds)
	} as unknown as Ride;
	const handle = carryPassenger({
		board: () => inner, get canLeave() {
			return Math.abs(train.state.speed) < 0.5 && train.canGetOut;
		}, exit: () => train.exitSpot(() => false), words: ''
	}, train, () => false);

	return {train, handle, ride: handle.board(0, 0, 0)};
}

const getStop = (train: TrainLine): {name: string; off: number} | null => {
	const near = line.stations.find(s => Math.abs(s.distance - train.middle) < 20);

	return near && {name: near.name, off: train.middle - near.distance};
};

describe('sitting in the scenery train (#1283)', () => {
	// frames of a good computer and of a slow phone
	test.each([1 / 60, 0.1])('from 民權西路 to 淡水 and back to 民權西路 by itself, every station on the mark, %f s a frame', frame => {
		const {train, handle, ride} = getOn('民權西路站');
		const stops: string[] = [];
		let wasOpen = false;
		let [seconds, fastest, open] = [0, 0, 0];

		while (stops.length < line.stations.length * 2 - 1 && seconds < 7200) {
			ride.move({throttle: 0, steer: 0, handbrake: false}, frame);
			seconds += frame;
			fastest = Math.max(fastest, Math.abs(train.state.speed));

			if (handle.canLeave && !wasOpen) {
				const stop = getStop(train);
				stops.push(stop?.name);
				expect(Math.abs(stop.off)).toBeLessThan(0.4);
				expect(train.state.speed).toBeCloseTo(0, 6);

				// out onto the platform, above the rail, and from there back in
				const spot = train.exitSpot(() => false);
				expect(spot).not.toBeNull();
				expect(line.platforms.some(p => isInside(spot.x, spot.z, p.corners))).toBe(true);
				expect(train.floor(spot.x, spot.z, spot.y)).toBeCloseTo(spot.y, 5);
				expect(train.isBeside(spot.x, spot.z, spot.y)).toBe(true);
				open = seconds;
			} else if (!handle.canLeave && wasOpen) {
				// shut again before it goes
				expect(seconds - open).toBeCloseTo(TrainConfig.dwell - 3, 0);
			}

			wasOpen = handle.canLeave;
		}

		const names = line.stations.map(s => s.name);
		expect(stops).toEqual([...names, ...names.slice(0, -1).reverse()]);
		expect(fastest).toBeGreaterThan(TrainConfig.maxSpeed - 1);
		expect(fastest).toBeLessThanOrEqual(TrainConfig.maxSpeed);
	}, 60000);

	test('turning round leaves every car where it stands, and it goes back as fast as it came', () => {
		const {train} = getOn('淡水站');
		const all = Array.from({length: TrainConfig.cars}, (_, car) => car);
		const before = all.map(car => train.placeCar(car));
		const {distance} = train.state;
		const seat = train.getSeat();

		train.turnRound();
		expect(train.state.distance).toBeCloseTo(distance, 6);
		all.forEach(car => {
			const at = train.placeCar(TrainConfig.cars - 1 - car);
			expect(Math.hypot(at.x - before[car].x, at.z - before[car].z, at.y - before[car].y)).toBeLessThan(0.01);
			expect(Math.cos(at.heading - before[car].heading)).toBeCloseTo(-1, 4);
		});

		// one keeps the seat
		const after = train.getSeat();
		expect(Math.hypot(after.x - seat.x, after.z - seat.z)).toBeLessThan(0.02);
		expect(Math.cos(after.heading - seat.heading)).toBeCloseTo(1, 4);

		for (let i = 0; i < 300; i++) {
			train.step(-1, false, 0.1);
		}

		expect(train.state.speed).toBeCloseTo(-TrainConfig.maxSpeed, 1);
		expect(train.middle).toBeLessThan(last.distance - 200);
		// heights that come in while it goes back do not move it along the line
		const {middle} = train;
		train.refresh(() => 3);
		expect(train.middle).toBe(middle);
	});

	test('the window looks out to the left of the line, the other view out of the front, both ways', () => {
		const {train, ride} = getOn('竹圍站');
		const nose = (): {x: number; z: number} => {
			const at = train.placeCar(0);

			return {x: origin.x + at.x + Math.sin(at.heading) * TrainConfig.length / 2, z: origin.y + at.z + Math.cos(at.heading) * TrainConfig.length / 2};
		};
		const seat = ride.seat.at();
		const car = train.placeCar(0);
		// inside the car, across from the window, and sitting over the floor
		const left = (seat.x - origin.x - car.x) * Math.cos(car.heading) - (seat.z - origin.y - car.z) * Math.sin(car.heading);
		const [[seatLeft, seatUp]] = train.sockets[TrainConfig.seat];
		expect(left).toBeCloseTo(seatLeft, 5);
		expect(Math.abs(left)).toBeLessThan(TrainConfig.width / 2);
		expect(seat.y - car.y).toBeCloseTo(seatUp, 1);
		expect(ride.seat.turn()).toBeGreaterThan(MathUtils.toRad(45));
		expect(ride.seat.other()).toBe('看車頭');

		ride.seat.change();
		expect(ride.seat.turn()).toBe(0);
		expect(ride.seat.other()).toBe('看窗外');

		for (const way of [1, -1]) {
			const eye = ride.seat.at();
			const at = nose();
			// behind the windscreen
			expect(Math.hypot(eye.x - at.x, eye.z - at.z)).toBeCloseTo(TrainConfig.length / 2 - train.sockets[TrainConfig.front][0][2], 4);
			expect(Math.cos(eye.heading - train.pose.heading)).toBeCloseTo(way, 3);
			train.turnRound();
		}
	});

	test('nobody gets out on the way, and what is written says where one is', () => {
		const {handle, ride, train} = getOn('關渡站');
		const go = (seconds: number): void => {
			for (let i = 0; i < seconds * 10; i++) {
				ride.move({throttle: 1, steer: 0, handbrake: true}, 0.1);
			}
		};

		expect(handle.canLeave).toBe(true);
		expect(handle.words).toContain('關渡站到了　下一站 竹圍站');
		go(TrainConfig.dwell + 1);
		expect(handle.canLeave).toBe(false);
		go(30);
		expect(handle.words).toContain('下一站 竹圍站　60 km/h');
		// held back by a map that has not come: it does not open its doors there, and goes on
		train.stop();
		expect(handle.canLeave).toBe(false);
		go(20);
		expect(train.state.speed).toBeGreaterThan(10);

		// the last one
		const end = getOn(last.name);
		expect(end.handle.words).toContain(`${last.name}（終點，等一下往回開）　下一站 紅樹林站`);
		expect(getOn(first.name).handle.words).toContain('民權西路站到了　下一站 圓山站');
	});

	test('driving it oneself is off unless asked for', () => {
		expect(TrainConfig.drive).toBe(false);
		expect(wantsDriving('?train')).toBe(false);
		expect(wantsDriving('?train=shipai&drive')).toBe(true);
		expect(wantsDriving('?train', {...TrainConfig, drive: true})).toBe(true);
	});
});
