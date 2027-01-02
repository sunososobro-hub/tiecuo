// 「國道」 (#1566): the player's car and the others on one carriageway, as metres along it and lanes across it. Pure numbers: no drawing.
// The numbers and words are "freeway" of src/resources/config.json. 自己寫 freeway：partmoor 沒有閃燈讓路、逼車這種車流零件
// Lane 0 is the one on the left

export interface FreewayRules {
	/** lat, lon of both ends of the way */
	from: [number, number];
	to: [number, number];
	laneWidth: number;
	/** m/s and m/s² of the player */
	topSpeed: number;
	pull: number;
	brake: number;
	coast: number;
	/** Seconds from one lane to the next */
	laneSeconds: number;
	/** The others: how many, how far apart, how fast (least and most) */
	count: number;
	spacing: number;
	slow: number;
	fast: number;
	/** Share of the drivers that lose their temper */
	hotShare: number;
	/** Metres ahead in which a flash of the headlights is seen, and seconds until it can flash again */
	flashRange: number;
	flashRest: number;
	/** Seconds with the indicator on before a driver moves over */
	signalSeconds: number;
	/** A hot one: brakes so hard for so long, m/s² and seconds */
	tapBrake: number;
	tapSeconds: number;
	/** Then sits this many metres behind for so long; it cuts in when the player has not let it by */
	tailGap: number;
	tailSeconds: number;
	/** Points */
	yieldPoints: number;
	passPoints: number;
	/** One point for so many metres */
	metresPerPoint: number;
	words: {[key in FreewayWord]: string};
}

export type FreewayWord = 'yield' | 'hot' | 'tail' | 'letGo' | 'cut' | 'crash' | 'arrived' | 'auto' | 'flash' | 'autoOn' | 'autoOff' | 'again' | 'home' | 'loading' | 'failed';

export const FreewayRules: FreewayRules = {
	from: [24.92676, 121.17276], to: [24.89347, 121.113], laneWidth: 3,
	topSpeed: 33, pull: 4, brake: 9, coast: 0.6, laneSeconds: 0.7,
	count: 10, spacing: 45, slow: 20, fast: 24, hotShare: 0.35,
	flashRange: 45, flashRest: 1, signalSeconds: 1.2, tapBrake: 5, tapSeconds: 1.2, tailGap: 6, tailSeconds: 7,
	yieldPoints: 100, passPoints: 150, metresPerPoint: 10,
	words: {
		yield: '前車讓你了', hot: '遇到火氣大的', tail: '後車貼上來了，換車道讓他走', letGo: '讓他走了，連續保住', cut: '他切到前面了',
		crash: '撞車了', arrived: '到了', auto: '看風景中', flash: '閃大燈', autoOn: '看風景', autoOff: '自己開',
		again: '再開一次', home: '回首頁', loading: '上國道…', failed: '路線載不出來'
	}
};

/** What config.json says, where it makes sense; the rest stays */
export function applyFreeway(raw?: unknown): void {
	const given = (raw ?? {}) as Record<string, unknown>;
	const target = FreewayRules as unknown as Record<string, unknown>;

	for (const [key, value] of Object.entries(given)) {
		if (typeof target[key] === 'number' && typeof value === 'number' && Number.isFinite(value) && value >= 0) {
			target[key] = value;
		}
	}

	for (const key of ['from', 'to'] as const) {
		const spot = given[key];

		if (Array.isArray(spot) && spot.length === 2 && spot.every(Number.isFinite)) {
			FreewayRules[key] = [spot[0], spot[1]];
		}
	}

	for (const [key, value] of Object.entries((given.words ?? {}) as Record<string, unknown>)) {
		if (key in FreewayRules.words && typeof value === 'string') {
			FreewayRules.words[key as FreewayWord] = value;
		}
	}
}

export type Temper = 'yield' | 'hot';
/** `signal`: indicator on, about to move over. A hot one then `tap`s the brakes, `drop`s back, `tail`s, and `cut`s in or `leave`s */
export type Mood = 'calm' | 'signal' | 'gone' | 'tap' | 'drop' | 'tail' | 'cut' | 'leave';

export interface Driver {
	id: number;
	/** Metres along the way */
	s: number;
	/** Where it is across, in lanes, and where it is going */
	lane: number;
	want: number;
	speed: number;
	cruise: number;
	length: number;
	temper: Temper;
	mood: Mood;
	/** Seconds in this mood */
	time: number;
}

export interface FreewayState {
	lanes: number;
	length: number;
	s: number;
	lane: number;
	want: number;
	speed: number;
	score: number;
	streak: number;
	cars: Driver[];
	/** Looking at the view: it drives itself and nothing happens */
	isAuto: boolean;
	over: 'crash' | 'arrived' | null;
	/** What happened last, for the screen; `said` counts up with each */
	word: FreewayWord | null;
	said: number;
	flashWait: number;
	metres: number;
	nextId: number;
}

export interface FreewayInput {
	/** -1 brake to 1 full throttle */
	throttle: number;
	/** -1 one lane to the left, 1 to the right, once for each push */
	change: -1 | 0 | 1;
	flash: boolean;
}

/** Of the player's car */
export const PlayerLength = 4.6;
/** Nearer than this across, in metres, two cars touch */
const Wide = 1.8;
/** Metres one keeps to whoever is ahead */
const Keep = 8;
/** Behind and ahead of this the others are taken away, metres */
const Behind = 70;
const Ahead = 320;
/** A new one comes no nearer than this */
const Fresh = 150;

function addDriver(state: FreewayState, s: number, random: () => number): void {
	const {slow, fast, hotShare} = FreewayRules;
	const lane = Math.floor(random() * state.lanes);
	const cruise = slow + random() * Math.max(0, fast - slow);

	state.cars.push({
		id: state.nextId++, s, lane, want: lane, speed: cruise, cruise, length: PlayerLength,
		temper: random() < hotShare ? 'hot' : 'yield', mood: 'calm', time: 0
	});
}

export function createFreeway(lanes: number, length: number, random: () => number = Math.random): FreewayState {
	const own = Math.max(0, lanes - 2);
	const state: FreewayState = {
		lanes, length, s: 20, lane: own, want: own, speed: 0, score: 0, streak: 0, cars: [], isAuto: false, over: null,
		word: null, said: 0, flashWait: 0, metres: 0, nextId: 0
	};

	for (let i = 0; i < FreewayRules.count; i++) {
		addDriver(state, 20 + (i + 1) * FreewayRules.spacing, random);
	}

	// one right ahead, to flash at
	Object.assign(state.cars[0], {s: 50, lane: own, want: own});

	return state;
}

function say(state: FreewayState, word: FreewayWord): void {
	state.word = word;
	state.said++;
}

const isAcross = (a: number, b: number): boolean => Math.abs(a - b) * FreewayRules.laneWidth < Wide;

const slide = (lane: number, want: number, seconds: number): number => {
	const most = seconds / Math.max(0.1, FreewayRules.laneSeconds);

	return lane + Math.max(-most, Math.min(most, want - lane));
};

function setMood(car: Driver, mood: Mood): void {
	car.mood = mood;
	car.time = 0;
}

/** Is there room for it in that lane */
function isFree(state: FreewayState, car: Driver, lane: number): boolean {
	const near = (s: number, other: number): boolean => Math.abs(s - car.s) < PlayerLength + 4 && Math.round(other) === lane;

	return lane >= 0 && lane < state.lanes && !near(state.s, state.want) && !state.cars.some(o => o !== car && near(o.s, o.want));
}

/** The next lane it can move into: to the right first, as it should be */
const findLane = (state: FreewayState, car: Driver): number | null =>
	[Math.round(car.lane) + 1, Math.round(car.lane) - 1].find(lane => isFree(state, car, lane)) ?? null;

/** The car that sees the headlights: the nearest one ahead in the player's lane */
export function getFlashed(state: FreewayState): Driver | null {
	return state.cars
		.filter(car => car.s > state.s && car.s - state.s < FreewayRules.flashRange && isAcross(car.lane, state.lane))
		.sort((a, b) => a.s - b.s)[0] ?? null;
}

function flash(state: FreewayState): void {
	const car = getFlashed(state);

	state.flashWait = FreewayRules.flashRest;

	if (car?.mood !== 'calm') {
		return;
	}

	if (car.temper === 'hot') {
		setMood(car, 'tap');
		say(state, 'hot');
	} else {
		setMood(car, 'signal');
	}
}

/** How fast it may go behind whoever is ahead of it in its lane */
function getMost(state: FreewayState, car: Driver, gap: number): number {
	let most = Infinity;
	const behind = (s: number, lane: number, speed: number): void => {
		if (s > car.s && (isAcross(lane, car.lane) || isAcross(lane, car.want))) {
			most = Math.min(most, Math.max(0, speed + (s - car.s - PlayerLength - gap) * 0.8));
		}
	};

	behind(state.s, state.lane, state.speed);
	state.cars.forEach(o => o !== car && behind(o.s, o.lane, o.speed));

	return most;
}

function moveDriver(state: FreewayState, car: Driver, seconds: number): void {
	const rules = FreewayRules;
	let want = car.cruise;
	let gap = Keep;
	let brake = rules.brake;

	car.time += seconds;

	if (car.mood === 'signal' && car.time >= rules.signalSeconds) {
		const lane = findLane(state, car);

		if (lane !== null) {
			car.want = lane;
			setMood(car, 'gone');
			state.streak++;
			state.score += rules.yieldPoints * state.streak;
			say(state, 'yield');
		}
	} else if (car.mood === 'tap') {
		if (car.time < rules.tapSeconds) {
			car.speed = Math.max(8, car.speed - rules.tapBrake * seconds);
			want = car.speed;
		} else {
			const lane = findLane(state, car);

			if (lane === null) {
				want = car.speed;
			} else {
				car.want = lane;
				setMood(car, 'drop');
			}
		}
	} else if (car.mood === 'drop') {
		// lets the player by, then comes in behind
		want = Math.max(6, state.speed - 8);

		if (car.s < state.s - PlayerLength - rules.tailGap) {
			car.want = state.want;
			setMood(car, 'tail');
			say(state, 'tail');
		} else if (car.time > 10) {
			setMood(car, 'gone');
		}
	} else if (car.mood === 'tail') {
		want = rules.topSpeed + 4;
		gap = rules.tailGap - PlayerLength / 2;

		if (state.want !== car.want) {
			// it has been let by: straight on, and the streak stays
			setMood(car, 'leave');
			state.streak++;
			state.score += rules.passPoints;
			say(state, 'letGo');
		} else if (car.time >= rules.tailSeconds) {
			const lane = findLane(state, car);

			if (lane !== null) {
				car.want = lane;
				setMood(car, 'cut');
			}
		}
	} else if (car.mood === 'cut') {
		want = state.speed + 8;

		if (car.s > state.s + PlayerLength + 6) {
			car.want = state.want;
			car.speed = Math.min(car.speed, state.speed - 4);
			setMood(car, 'gone');
			car.cruise = Math.max(8, state.speed - 6);
			state.streak = 0;
			say(state, 'cut');
		} else if (car.time > 10) {
			setMood(car, 'gone');
		}
	} else if (car.mood === 'leave') {
		want = rules.topSpeed + 6;
	}

	if (car.mood === 'cut') {
		// beside the player nobody is in its way
		car.speed = want;
	} else {
		const most = Math.min(want, getMost(state, car, gap));

		car.speed = most < car.speed ? Math.max(most, car.speed - brake * seconds) : Math.min(most, car.speed + rules.pull * 1.5 * seconds);
	}

	car.lane = slide(car.lane, car.want, seconds);
	car.s += Math.max(0, car.speed) * seconds;
}

export function setAuto(state: FreewayState, isAuto: boolean): void {
	state.isAuto = isAuto;

	if (isAuto) {
		for (const car of state.cars) {
			if (car.mood !== 'calm') {
				setMood(car, 'gone');
			}
		}
	}
}

export function stepFreeway(state: FreewayState, input: FreewayInput, seconds: number, random: () => number = Math.random): void {
	if (state.over) {
		return;
	}

	const rules = FreewayRules;

	state.flashWait = Math.max(0, state.flashWait - seconds);

	if (state.isAuto) {
		const ahead = state.cars.filter(car => car.s > state.s && isAcross(car.lane, state.lane)).sort((a, b) => a.s - b.s)[0];
		const most = ahead ? Math.max(0, ahead.speed + (ahead.s - state.s - PlayerLength - Keep * 2) * 0.5) : Infinity;
		const want = Math.min(rules.slow, most);

		state.speed += Math.max(-rules.brake * seconds, Math.min(rules.pull * seconds, want - state.speed));
	} else {
		const pull = input.throttle > 0 ? rules.pull * input.throttle : input.throttle < 0 ? rules.brake * input.throttle : -rules.coast;

		state.speed = Math.max(0, Math.min(rules.topSpeed, state.speed + pull * seconds));

		if (input.change) {
			state.want = Math.max(0, Math.min(state.lanes - 1, state.want + input.change));
		}

		if (input.flash && state.flashWait <= 0) {
			flash(state);
		}
	}

	state.lane = slide(state.lane, state.want, seconds);

	const moved = state.speed * seconds;

	state.s += moved;

	if (!state.isAuto) {
		const before = Math.floor(state.metres / rules.metresPerPoint);

		state.metres += moved;
		state.score += Math.floor(state.metres / rules.metresPerPoint) - before;
	}

	// nobody drives off while the player has not started
	for (const car of state.isAuto || state.metres > 0 ? state.cars : []) {
		moveDriver(state, car, seconds);

		if (Math.abs(car.s - state.s) < (car.length + PlayerLength) / 2 && isAcross(car.lane, state.lane)) {
			if (state.isAuto) {
				// nothing happens to who only looks
				car.s = state.s + PlayerLength + 1;
			} else {
				state.over = 'crash';
				state.speed = 0;
				car.speed = 0;
				say(state, 'crash');

				return;
			}
		}
	}

	state.cars = state.cars.filter(car => car.s > state.s - Behind && car.s < state.length && car.s < state.s + Ahead);

	// new ones far ahead, where nobody sees them come
	const next = Math.max(state.s + Fresh, ...state.cars.map(car => car.s + rules.spacing));

	if (state.cars.length < rules.count && next < state.length) {
		addDriver(state, next, random);
	}

	if (state.s >= state.length) {
		state.s = state.length;
		state.over = 'arrived';
		state.speed = 0;
		say(state, 'arrived');
	}
}
