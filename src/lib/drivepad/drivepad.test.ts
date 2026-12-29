import {getSliderSteer, Pedals, slidePedal} from "./drivepad";
import {createDriveState, stepDrive, VehicleSpec} from "../../app/vehicles/drive";
import {getSlideInput} from "../../app/vehicles/driveFeel";

describe('the pedals', () => {
	const Gas = {left: 700};
	const Brake = {right: 680};

	it('go only while the gas is held', () => {
		const pedals = new Pedals();
		expect(pedals.step(0).throttle).toBe(0);
		pedals.press('gas', 0);
		expect(pedals.step(0).throttle).toBe(1);
		expect(pedals.step(12).throttle).toBe(1);
		pedals.lift('gas');
		expect(pedals.step(12).throttle).toBe(0);
	});

	it('one tap on the brake stops and stays stopped', () => {
		const pedals = new Pedals();
		pedals.press('brake', 12);
		pedals.lift('brake');
		expect(pedals.step(8).throttle).toBe(-1);
		expect(pedals.step(0.1).throttle).toBe(0);
		expect(pedals.step(0).throttle).toBe(0);
	});

	it('goes backwards only when pressed again after the stop', () => {
		const pedals = new Pedals();
		pedals.press('brake', 12);
		expect(pedals.step(0).throttle).toBe(0);
		pedals.lift('brake');
		pedals.press('brake', 0);
		expect(pedals.step(-2).throttle).toBe(-1);
		pedals.lift('brake');
		expect(pedals.step(-2).throttle).toBe(0);
	});

	it('a thumb slides from the gas to the brake and back', () => {
		const pedals = new Pedals();
		pedals.press('gas', 0);
		pedals.slide('gas', 690, Gas, Brake, 12);
		expect(pedals.step(12).throttle).toBe(1);
		pedals.slide('gas', 670, Gas, Brake, 12);
		expect([pedals.isHeld('gas'), pedals.isHeld('brake')]).toEqual([false, true]);
		expect(pedals.step(12).throttle).toBe(-1);
		pedals.slide('gas', 690, Gas, Brake, 11);
		expect(pedals.step(11).throttle).toBe(-1);
		pedals.slide('gas', 710, Gas, Brake, 10);
		expect(pedals.step(10).throttle).toBe(1);
		pedals.lift('gas');
		expect(pedals.step(10).throttle).toBe(0);
		expect(slidePedal('brake', 720, Gas, Brake)).toBe('gas');
	});

	it('a brake under a second finger wins while it is held, then the gas goes on', () => {
		const pedals = new Pedals();
		pedals.press('gas', 0);
		pedals.press('brake', 12);
		pedals.turn(1);
		expect(pedals.step(12)).toMatchObject({throttle: -1, handbrake: true});
		expect(pedals.step(0).throttle).toBe(0);
		pedals.lift('brake');
		expect(pedals.step(0).throttle).toBe(1);
	});

	it('a finger that was let go of has to come down again', () => {
		const pedals = new Pedals();
		pedals.press('gas', 0);
		pedals.release();
		pedals.slide('gas', 710, Gas, Brake, 5);
		expect(pedals.step(5).throttle).toBe(0);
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
				stepDrive(state, getSlideInput(pedals.step(state.speed), state), spec, 1 / 60, 1, () => 0);
			}
		};

		run(2);
		expect(state.speed).toBe(0);
		pedals.press('gas', 0);
		run(3);
		const fast = state.speed;
		expect(fast).toBeGreaterThan(8);
		expect(state.heading).toBeCloseTo(0);
		pedals.turn(1);
		run(1);
		expect(state.heading).toBeLessThan(-0.1);
		pedals.turn(0);
		pedals.lift('gas');
		const before = state.speed;
		run(1);
		expect(state.speed).toBeLessThan(before);
		expect(state.speed).toBeGreaterThan(0);
		run(15);
		expect(state.speed).toBe(0);
	});

	it('slides when braking in a bend, not on a small correction', () => {
		const pedals = new Pedals();
		pedals.turn(-0.3);
		pedals.press('brake', 10);
		expect(pedals.step(10)).toEqual({throttle: -1, steer: -0.3, handbrake: false});
		pedals.turn(-0.8);
		expect(pedals.step(10).handbrake).toBe(true);
		pedals.release();
		expect(pedals.step(10)).toEqual({throttle: 0, steer: 0, handbrake: false});
	});
});

describe('the slider', () => {
	it('is straight in the middle, full at the ends and no further', () => {
		expect(getSliderSteer(200, 100, 200, 60)).toBe(0);
		expect(getSliderSteer(204, 100, 200, 60)).toBe(0);
		expect(getSliderSteer(270, 100, 200, 60)).toBe(1);
		expect(getSliderSteer(130, 100, 200, 60)).toBe(-1);
		expect(getSliderSteer(900, 100, 200, 60)).toBe(1);
		expect(getSliderSteer(235, 100, 200, 60)).toBeCloseTo((0.5 - 0.08) / 0.92);
		expect(getSliderSteer(50, 0, 0, 0)).toBe(0);
	});
});
