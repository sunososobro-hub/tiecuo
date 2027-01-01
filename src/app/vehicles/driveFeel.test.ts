import '../../../partmoor/drivepad/drivepad.js';
import {createDriveState, Depth, DriveState, stepDrive, VehicleSpec} from './drive';
import {CrashPace, getCrashDamage, getLaunchSpec, getSlideInput, getThrow, isThrown, stepFraming} from './driveFeel';
import getVehicleSpec from './specs';
import {CarKinds} from '~/lib/game/cars';
import {applyTuning, Tuning} from '~/lib/game/tuning';

applyTuning();

const all: [string, VehicleSpec][] = [
	['scooter', getVehicleSpec('scooter', 0)], ...CarKinds.map(({body}, i): [string, VehicleSpec] => [body, getVehicleSpec('car', i)])
];
const Free: Depth = () => 0;

function run(
	state: DriveState, spec: VehicleSpec, throttle: number, steer: number, seconds: number, depth: Depth = Free,
	each: () => void = (): void => undefined
): void {
	for (let i = 0; i < seconds * 60; i++) {
		const input = getSlideInput({throttle, steer, handbrake: false}, state);

		stepDrive(state, input, getLaunchSpec(spec, state, input), 1 / 60, 1, depth);
		each();
	}
}

const start = (): DriveState => createDriveState({x: 0, z: 0, heading: 0});

describe.each(all)('%s', (_, spec) => {
	it('has a feel and a camera of its own', () => {
		expect(spec.feel.slip).toBeGreaterThan(0);
		expect(spec.feel.bounce).toBeGreaterThan(0);
		expect(spec.camera.wide).toBeGreaterThan(0);
		// a scooter leans in, everything else out
		expect(Boolean(spec.feel.bank)).toBe(spec.lean > 0);
		expect(Boolean(spec.feel.roll)).toBe(spec.lean === 0);
	});

	it('reaches its top speed and no more, and stops when braked', () => {
		const state = start();
		run(state, spec, 1, 0, 12);
		expect(state.speed).toBeCloseTo(spec.maxSpeed, 1);

		run(state, spec, -1, 0, spec.maxSpeed / spec.braking + 0.3);
		expect(Math.abs(state.speed)).toBeLessThan(spec.reverseSpeed);
	});

	it('slides when braked in a bend, never spins round, and is straight again soon after', () => {
		const state = start();
		run(state, spec, 1, 0, 10);
		let slide = 0;
		let apart = 0;
		run(state, spec, -1, 1, 1, Free, () => {
			slide = Math.max(slide, Math.abs(state.slide));

			if (state.speed > 3) {
				apart = Math.max(apart, Math.abs(Math.atan2(state.slide, state.speed)));
			}
		});
		expect(slide).toBeGreaterThan(0.6);
		expect(apart).toBeLessThan(1.1);

		run(state, spec, 1, 0, 1.5);
		expect(Math.abs(state.slide)).toBeLessThan(0.2);
		const {heading} = state;
		run(state, spec, 1, 0, 1);
		expect(Math.abs(state.heading - heading)).toBeLessThan(0.05);
	});

	it('scrapes along a wall and goes on', () => {
		const state = createDriveState({x: 0, z: 0, heading: 0.2});
		const wall: Depth = (x, _z, radius) => Math.max(0, x + radius - 25);
		run(state, spec, 1, 0, 5.5, Free);
		state.x = 20;
		state.z = 0;
		const {speed} = state;
		run(state, spec, 1, 0, 2, wall);

		expect(state.speed).toBeGreaterThan(speed * 0.75);
		expect(state.x + spec.width / 2).toBeLessThan(25.1);
	});

	it('loses most of its speed head on, but bounces', () => {
		const state = start();
		run(state, spec, 1, 0, 8);
		state.z = 0;
		const wall: Depth = (_x, z, radius) => Math.max(0, z + radius - 15);
		let hardest = 0;
		let back = 0;
		run(state, spec, 1, 0, 1.6, wall, () => {
			hardest = Math.max(hardest, state.hit?.speed ?? 0);
			back = Math.min(back, state.speed);
		});

		expect(hardest).toBeGreaterThan(10);
		expect(back).toBeLessThan(-1);
		expect(isThrown(spec, hardest)).toBe(spec.lean > 0);
	});
});

test('the first second has a push to it, and the tail sits', () => {
	const spec = getVehicleSpec('car', 0);
	const [quick, plain] = [start(), start()];
	let sat = 0;
	run(quick, spec, 1, 0, 1, Free, () => sat = Math.min(sat, quick.pitch));

	for (let i = 0; i < 60; i++) {
		stepDrive(plain, {throttle: 1, steer: 0, handbrake: false}, spec, 1 / 60, 1, Free);
	}

	expect(quick.speed).toBeGreaterThan(plain.speed * 1.3);
	expect(sat).toBeLessThan(-0.02);
});

test('braking straight on or slowly is no slide', () => {
	const state = start();
	const input = {throttle: -1, steer: 1, handbrake: false};
	expect(getSlideInput(input, state)).toBe(input);

	state.speed = 12;
	expect(getSlideInput(input, state).handbrake).toBe(true);
	expect(getSlideInput({...input, steer: 0.1}, state).handbrake).toBe(false);
});

test('in a bend the vehicle goes to the inside of the picture first, and the camera comes back', () => {
	const spec = getVehicleSpec('car', 0);
	const state = {...start(), speed: spec.maxSpeed, steer: 1};
	const framing = {fast: 0, aside: 0};
	let chase = spec.chase;

	for (let i = 0; i < 120; i++) {
		chase = stepFraming(framing, state, spec, 1 / 60);
	}

	expect(framing.aside).toBeGreaterThan(0.8);
	expect(chase.back).toBeGreaterThan(spec.chase.back);
	expect(chase.up).toBeLessThan(spec.chase.up);
	state.steer = 0;

	for (let i = 0; i < 120; i++) {
		stepFraming(framing, state, spec, 1 / 60);
	}

	expect(framing.aside).toBeLessThan(0.02);
});

test('time goes slower only at a heavy hit, for a moment, and not again at once', () => {
	const pace = new CrashPace();
	pace.hit(3);
	expect(pace.step(0.016)).toBe(1);

	pace.hit(12);
	const slow = Array.from({length: 60}, () => {
		pace.hit(12);

		return pace.step(1 / 60);
	}).filter(value => value < 1).length;
	expect(slow).toBeGreaterThanOrEqual(17);
	expect(slow).toBeLessThanOrEqual(19);
});

test('the rider flies on over the handlebars, and it costs more the harder it was', () => {
	const state = start();
	Object.assign(state, {speed: -3, slide: 0, hit: {speed: 12, x: 0, z: -1, left: 0, forward: 0.9}});
	const push = getThrow(state, 12);

	expect(push.z).toBeGreaterThan(3);
	expect(push.y).toBeGreaterThan(1);
	expect(getCrashDamage(Tuning.game.crashSpeed)).toBeCloseTo(Tuning.game.crashDamage);
	expect(getCrashDamage(14)).toBeGreaterThan(Tuning.game.crashDamage);
	expect(getCrashDamage(1000)).toBe(1);
});

// the pedals themselves are tested in partmoor (`drivepad`); here they drive a car of this game
it('the pedals of a phone drive a car: held it goes and turns, let go it rolls to a stop (#840)', () => {
	const spec: VehicleSpec = {
		length: 4.6, width: 1.8, maxSpeed: 16, reverseSpeed: 4, acceleration: 4, braking: 10, drag: 1.5, turnRadius: 5, grip: 6,
		lean: 0, eye: {left: 0.4, up: 1.2, forward: 0}, chase: {back: 8, up: 2}
	};
	const pedals = Partmoor.createPedals();
	const state = createDriveState({x: 0, z: 0, heading: 0});
	const run = (seconds: number): void => {
		for (let i = 0; i < seconds * 60; i++) {
			stepDrive(state, getSlideInput(pedals.step(state.speed), state), spec, 1 / 60, 1, Free);
		}
	};

	run(2);
	expect(state.speed).toBe(0);
	pedals.press('gas', 0);
	run(3);
	expect(state.speed).toBeGreaterThan(8);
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
