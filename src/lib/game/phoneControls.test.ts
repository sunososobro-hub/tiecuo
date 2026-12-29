import {Box, getBox, getOwnPlace, locksRun, Pedals, PhoneButton, pickNear, slidePedal} from "./phoneControls";
import {createDriveState, stepDrive, VehicleSpec} from "../../app/vehicles/drive";
import {getSlideInput} from "../../app/vehicles/driveFeel";

const Phones: [number, number][] = [[640, 360], [740, 360], [844, 390], [932, 430]];
/** What is on the screen together. Beside the gear, the dots and the view at the upper right, 48 pixels each */
const States: Record<string, PhoneButton[]> = {
	walking: ['stick', 'near', 'fire', 'push'],
	// one of the dead at a shut door with a wall to climb (#810)
	dead: ['stick', 'near', 'fire', 'push', 'leave', 'eye', 'search'],
	driving: ['left', 'right', 'leave', 'brake', 'gas'],
	// one of the dead with somebody in reach of the tongue (#788), at a door with a wall to climb
	tongue: ['stick', 'near', 'fire', 'tongue', 'push', 'leave', 'eye', 'search']
};

const gap = (a: Box, b: Box): number => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom);

describe('the places of the buttons', () => {
	it.each(Phones)('do not touch each other, the edges, or the middle at %i x %i', (width, height) => {
		const corner: Box = {left: width - 172, right: width - 12, top: 8, bottom: 56};
		const ammo: Box = {left: width / 2 - 75, right: width / 2 + 75, top: height - 60, bottom: height};

		for (const names of Object.values(States)) {
			const boxes = [...names.map(name => getBox(name, width, height)), corner, ammo];

			boxes.forEach((box, i) => {
				expect(box.right - box.left).toBeGreaterThanOrEqual(48);
				expect(box.bottom - box.top).toBeGreaterThanOrEqual(48);
				expect(Math.min(box.left, box.top, width - box.right, height - box.bottom)).toBeGreaterThanOrEqual(0);
				boxes.slice(i + 1).forEach(other => expect(gap(box, other)).toBeGreaterThanOrEqual(8));
			});

			for (const name of names) {
				const box = getBox(name, width, height);
				expect(box.right <= width / 3 || box.left >= width * 0.64).toBe(true);
			}
		}
	});
});

it('one thing at a time stands beside the trigger', () => {
	expect(pickNear(['L', 'Q', 'E'], ['E', 'Q'])).toBe('E');
	expect(pickNear(['L'], ['E', 'Q'])).toBe(null);
});

it('a door in reach keeps the place beside the trigger for one of the dead at a wall', () => {
	const shown = ['fire', 'G', 'E'];
	expect(shown.map(key => getOwnPlace(key, true))).toEqual(['fire', 'leave', null]);
	expect(pickNear(shown.filter(key => !getOwnPlace(key, true)), ['E', 'J'])).toBe('E');
});

it('a run is kept only when the thumb went far ahead', () => {
	expect(locksRun(10, -130, 60)).toBe(true);
	expect(locksRun(10, -100, 60)).toBe(false);
	expect(locksRun(100, -130, 60)).toBe(false);
	expect(locksRun(0, 200, 60)).toBe(false);
});

describe('the pedals', () => {
	const Gas = {left: 700};
	const Brake = {right: 680};

	it('go only while the gas is held', () => {
		const pedals = new Pedals();
		expect(pedals.step(1, 0).throttle).toBe(0);
		pedals.press('gas', 0);
		expect(pedals.step(0.1, 0).throttle).toBe(1);
		expect(pedals.step(5, 12).throttle).toBe(1);
		pedals.lift('gas');
		expect(pedals.step(0.1, 12).throttle).toBe(0);
	});

	it('one tap on the brake stops and stays stopped', () => {
		const pedals = new Pedals();
		pedals.press('brake', 12);
		pedals.lift('brake');
		expect(pedals.step(0.1, 8).throttle).toBe(-1);
		expect(pedals.step(0.1, 0.1).throttle).toBe(0);
		expect(pedals.step(0.1, 0).throttle).toBe(0);
	});

	it('goes backwards only when pressed again after the stop', () => {
		const pedals = new Pedals();
		pedals.press('brake', 12);
		expect(pedals.step(0.1, 0).throttle).toBe(0);
		pedals.lift('brake');
		pedals.press('brake', 0);
		expect(pedals.step(0.1, -2).throttle).toBe(-1);
		pedals.lift('brake');
		expect(pedals.step(0.1, -2).throttle).toBe(0);
	});

	it('a thumb slides from the gas to the brake and back', () => {
		const pedals = new Pedals();
		pedals.press('gas', 0);
		pedals.slide('gas', 690, Gas, Brake, 12);
		expect(pedals.step(0.1, 12).throttle).toBe(1);
		pedals.slide('gas', 670, Gas, Brake, 12);
		expect([pedals.isHeld('gas'), pedals.isHeld('brake')]).toEqual([false, true]);
		expect(pedals.step(0.1, 12).throttle).toBe(-1);
		pedals.slide('gas', 690, Gas, Brake, 11);
		expect(pedals.step(0.1, 11).throttle).toBe(-1);
		pedals.slide('gas', 710, Gas, Brake, 10);
		expect(pedals.step(0.1, 10).throttle).toBe(1);
		pedals.lift('gas');
		expect(pedals.step(0.1, 10).throttle).toBe(0);
		expect(slidePedal('brake', 720, Gas, Brake)).toBe('gas');
	});

	it('a brake under a second finger wins while it is held, then the gas goes on', () => {
		const pedals = new Pedals();
		pedals.press('gas', 0);
		pedals.press('brake', 12);
		pedals.pressSteer('right', true);
		expect(pedals.step(0.1, 12)).toMatchObject({throttle: -1, handbrake: true});
		expect(pedals.step(0.1, 0).throttle).toBe(0);
		pedals.lift('brake');
		expect(pedals.step(0.1, 0).throttle).toBe(1);
	});

	it('a finger that was let go of has to come down again', () => {
		const pedals = new Pedals();
		pedals.press('gas', 0);
		pedals.release();
		pedals.slide('gas', 710, Gas, Brake, 5);
		expect(pedals.step(0.1, 5).throttle).toBe(0);
	});

	it('drive a car: held it goes and turns, let go it rolls to a stop', () => {
		const spec: VehicleSpec = {
			length: 4.6, width: 1.8, maxSpeed: 16, reverseSpeed: 4, acceleration: 4, braking: 10, drag: 1.5, turnRadius: 5, grip: 6,
			lean: 0, eye: {left: 0.4, up: 1.2, forward: 0}, chase: {back: 8, up: 2}
		};
		const pedals = new Pedals();
		const state = createDriveState({x: 0, z: 0, heading: 0});
		const run = (seconds: number): void => {
			for (let i = 0; i < seconds * 60; i++) {
				stepDrive(state, getSlideInput(pedals.step(1 / 60, state.speed), state), spec, 1 / 60, 1, () => 0);
			}
		};

		run(2);
		expect(state.speed).toBe(0);
		pedals.press('gas', 0);
		run(3);
		const fast = state.speed;
		expect(fast).toBeGreaterThan(8);
		expect(state.heading).toBeCloseTo(0);
		pedals.pressSteer('right', true);
		run(1);
		expect(state.heading).toBeLessThan(-0.1);
		pedals.pressSteer('right', false);
		pedals.lift('gas');
		const before = state.speed;
		run(1);
		expect(state.speed).toBeLessThan(before);
		expect(state.speed).toBeGreaterThan(0);
		run(15);
		expect(state.speed).toBe(0);
	});

	it('turns further the longer the arrow is held, and slides when braking in a bend', () => {
		const pedals = new Pedals();
		pedals.pressSteer('left', true);
		const first = pedals.step(0.02, 10);
		expect(first.steer).toBeCloseTo(-0.4);
		expect(first.handbrake).toBe(false);
		expect(pedals.step(1, 10).steer).toBe(-1);
		pedals.press('brake', 10);
		expect(pedals.step(0.02, 10).handbrake).toBe(true);
		pedals.release();
		expect(pedals.step(0.02, 10)).toEqual({throttle: 0, steer: 0, handbrake: false});
	});
});
