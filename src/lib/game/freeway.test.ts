import {createFreeway, Driver, FreewayInput, FreewayRules, FreewayState, setAuto, stepFreeway} from '~/lib/game/freeway';

const Idle: FreewayInput = {throttle: 0, change: 0, flash: false};

/** The player at 25 m/s in the right lane, one car 25 m ahead of it */
function meet(temper: Driver['temper']): FreewayState {
	const state = createFreeway(3, 5000, () => 0.5);
	const car: Driver = {...state.cars[0], s: 125, lane: 2, want: 2, speed: 22, cruise: 22, temper};

	Object.assign(state, {s: 100, lane: 2, want: 2, speed: 25, cars: [car]});
	stepFreeway(state, {...Idle, flash: true}, 0.05, () => 0.5);

	return state;
}

function run(state: FreewayState, seconds: number, input: () => FreewayInput, until: () => boolean = (): boolean => false): void {
	for (let t = 0; t < seconds && !until() && !state.over; t += 0.05) {
		stepFreeway(state, input(), 0.05, () => 0.5);
	}
}

const drive = (state: FreewayState, most: number) => (): FreewayInput => ({...Idle, throttle: state.speed < most ? 0.3 : -0.3});

test('a driver who gives way signals, moves over and scores', () => {
	const state = meet('yield');
	const car = state.cars[0];

	expect(car.mood).toBe('signal');
	run(state, 5, drive(state, 22), () => car.mood === 'gone');
	expect(state.word).toBe('yield');
	expect(car.want).not.toBe(2);
	expect(state.streak).toBe(1);
	expect(state.score).toBeGreaterThanOrEqual(FreewayRules.yieldPoints);
	expect(state.over).toBeNull();
});

test('a hot one taps the brakes, comes up behind, and who lets it by keeps the streak', () => {
	const state = meet('hot');
	const car = state.cars[0];

	expect(state.word).toBe('hot');
	state.streak = 2;
	run(state, 20, drive(state, 18), () => car.mood === 'tail');
	expect(car.mood).toBe('tail');
	stepFreeway(state, {...Idle, change: -1}, 0.05, () => 0.5);
	run(state, 0.1, drive(state, 18));
	expect(car.mood).toBe('leave');
	expect(state.streak).toBe(3);
	expect(state.over).toBeNull();
});

test('who does not let it by has it cut in, and hits it without braking', () => {
	const state = meet('hot');
	const car = state.cars[0];

	run(state, 20, drive(state, 18), () => car.mood === 'tail');
	run(state, 30, () => ({...Idle, throttle: 0.5}));
	expect(state.over).toBe('crash');
	expect(state.streak).toBe(0);
});

test('looking at the view nothing happens and nothing is scored', () => {
	const state = createFreeway(2, 20000);

	setAuto(state, true);
	run(state, 120, () => ({throttle: 1, change: 1, flash: true}));
	expect(state.over).toBeNull();
	expect(state.score).toBe(0);
	expect(state.cars.every(car => car.mood === 'calm')).toBe(true);
	expect(state.s).toBeGreaterThan(1000);
});

test('the way ends', () => {
	const state = createFreeway(2, 300);

	state.cars = [];
	Object.assign(state, {speed: 30, s: 280});
	run(state, 5, () => ({...Idle, throttle: 1}));
	expect(state.over).toBe('arrived');
});
