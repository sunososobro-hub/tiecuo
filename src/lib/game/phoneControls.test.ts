import {Box, getBox, locksRun, Pedals, PhoneButton, pickNear} from "./phoneControls";

const Phones: [number, number][] = [[640, 360], [740, 360], [844, 390], [932, 430]];
/** What is on the screen together. Beside the gear, the dots and the view at the upper right, 48 pixels each */
const States: Record<string, PhoneButton[]> = {
	walking: ['stick', 'near', 'fire'],
	driving: ['left', 'right', 'leave', 'brake', 'gas']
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

it('a run is kept only when the thumb went far ahead', () => {
	expect(locksRun(10, -130, 60)).toBe(true);
	expect(locksRun(10, -100, 60)).toBe(false);
	expect(locksRun(100, -130, 60)).toBe(false);
	expect(locksRun(0, 200, 60)).toBe(false);
});

describe('the pedals', () => {
	it('one tap on the gas goes on, one on the brake stops and stays stopped', () => {
		const pedals = new Pedals();
		pedals.pressGas();
		expect(pedals.step(0.1, 0).throttle).toBe(1);
		expect(pedals.step(5, 12).throttle).toBe(1);

		pedals.pressBrake(true, 12);
		pedals.pressBrake(false, 12);
		expect(pedals.isCruising).toBe(false);
		expect(pedals.step(0.1, 8).throttle).toBe(-1);
		expect(pedals.step(0.1, 0.1).throttle).toBe(0);
		expect(pedals.step(0.1, 0).throttle).toBe(0);
	});

	it('goes backwards only when pressed again after the stop', () => {
		const pedals = new Pedals();
		pedals.pressBrake(true, 12);
		expect(pedals.step(0.1, 0).throttle).toBe(0);
		pedals.pressBrake(false, 0);
		pedals.pressBrake(true, 0);
		expect(pedals.step(0.1, -2).throttle).toBe(-1);
		pedals.pressBrake(false, -2);
		expect(pedals.step(0.1, -2).throttle).toBe(0);
	});

	it('turns further the longer the arrow is held, and slides when braking in a bend', () => {
		const pedals = new Pedals();
		pedals.pressSteer('left', true);
		const first = pedals.step(0.02, 10);
		expect(first.steer).toBeCloseTo(-0.4);
		expect(first.handbrake).toBe(false);
		expect(pedals.step(1, 10).steer).toBe(-1);
		pedals.pressBrake(true, 10);
		expect(pedals.step(0.02, 10).handbrake).toBe(true);
		pedals.release();
		expect(pedals.step(0.02, 10)).toEqual({throttle: 0, steer: 0, handbrake: false});
	});
});
