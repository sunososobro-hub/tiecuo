import {covers, FramePace, getFreeTime, getRate, IdleRate, PhoneRate, SmoothRate} from "./framePace";

/** Times of the frames drawn on a screen of so many hertz, with a little unrest in the clock */
function run(hertz: number, rate: number | null, seconds: number = 10, isBusy: (time: number) => boolean = (): boolean => false): number[] {
	const pace = new FramePace();
	const drawn: number[] = [];

	for (let i = 0; i < hertz * seconds; i++) {
		const time = 5000 + i * 1000 / hertz + (i % 3 - 1) * 0.4;

		// nobody asks while the page is still at work
		if (!isBusy(time) && pace.take(time, rate)) {
			drawn.push(time);
		}
	}

	return drawn;
}

const gaps = (times: number[]): number[] => times.slice(1).map((time, i) => time - times[i]);

describe('FramePace', () => {
	test.each([60, 90, 120])('draws thirty steady frames on a screen of %i Hz', hertz => {
		const drawn = run(hertz, 30);

		expect(Math.abs(drawn.length - 300)).toBeLessThanOrEqual(1);
		gaps(drawn).forEach(gap => expect(Math.abs(gap - 1000 / 30)).toBeLessThan(2));
	});

	it('keeps the average on a screen of 144 Hz', () => {
		const drawn = run(144, 30);

		expect(Math.abs(drawn.length - 300)).toBeLessThanOrEqual(2);
		gaps(drawn).forEach(gap => expect(Math.abs(gap - 1000 / 30)).toBeLessThan(8));
	});

	it('draws every frame without a rate, and on a screen of 30 Hz', () => {
		expect(run(60, null)).toHaveLength(600);
		expect(run(30, 30)).toHaveLength(300);
	});

	it('does not hurry after a frame that took long', () => {
		const drawn = run(60, 30, 2, time => time > 5500 && time < 5700);

		gaps(drawn).forEach(gap => expect(gap).toBeGreaterThan(30));
		expect(gaps(drawn).filter(gap => gap > 40)).toHaveLength(1);
	});

	it('goes on at once when the rate goes up', () => {
		const pace = new FramePace();

		pace.take(0, IdleRate);
		expect(pace.take(17, IdleRate)).toBe(false);
		expect(pace.take(33, PhoneRate)).toBe(true);
	});
});

/** Which frames were drawn before partmoor's pace took over (#885): a quarter of a second, a hidden tab, and a clock set back by a little and by much */
describe('draws the same frames as ever', () => {
	const jumps = [0, 10000, -50, -5000];

	test.each<[number, number | null, string]>([
		[60, 60, 'XXXXXXXXXXXXXXX XXXXXXXXXXXXXXX XXXXXXXXXXXXXXX XXXXXXXXXXXXXXX'],
		[60, 30, 'X.X.X.X.X.X.X.X X.X.X.X.X.X.X.X X.X.X.X.X.X.X.X X.X.X.X.X.X.X.X'],
		[60, 10, 'X.....X.....X.. X.....X.....X.. ......X.....X.. X.....X.....X..'],
		[60, null, 'XXXXXXXXXXXXXXX XXXXXXXXXXXXXXX XXXXXXXXXXXXXXX XXXXXXXXXXXXXXX'],
		[90, 60, 'X.X.X.X.X.X.X.X.X.X.X.X X.X.X.X.X.X.X.X.X.X.X.X X.X.X.X.X.X.X.X.X.X.X.X X.X.X.X.X.X.X.X.X.X.X.X'],
		[90, 30, 'X..X..X..X..X..X..X..X. X..X..X..X..X..X..X..X. X..X..X..X..X..X..X..X. X..X..X..X..X..X..X..X.'],
		[90, 10, 'X........X........X.... X........X........X.... .........X........X.... X........X........X....'],
		[90, null, 'XXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXX'],
		[120, 60, 'X.X.X.X.X.X.X.X.X.X.X.X.X.X.X. X.X.X.X.X.X.X.X.X.X.X.X.X.X.X. X.X.X.X.X.X.X.X.X.X.X.X.X.X.X. X.X.X.X.X.X.X.X.X.X.X.X.X.X.X.'],
		[120, 30, 'X...X...X...X...X...X...X...X. X...X...X...X...X...X...X...X. X...X...X...X...X...X...X...X. X...X...X...X...X...X...X...X.'],
		[120, 10, 'X...........X...........X..... X...........X...........X..... ............X...........X..... X...........X...........X.....'],
		[120, null, 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'],
		[144, 60, 'X..X..X..X..X..X..X..X..X..X..X..X.. X..X..X..X..X..X..X..X..X..X..X..X.. X..X..X..X..X..X..X..X..X..X..X..X.. X..X..X..X..X..X..X..X..X..X..X..X..'],
		[144, 30, 'X....X....X...X....X....X....X....X. X....X....X...X....X....X....X....X. X....X....X...X....X....X....X....X. X....X....X...X....X....X....X....X.'],
		[144, 10, 'X.............X..............X...... X.............X..............X...... ..............X..............X...... X.............X..............X......'],
		[144, null, 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'],
		[165, 60, 'X..X..X..X..X..X..X..X..X..X..X..X..X..X.. X..X..X..X..X..X..X..X..X..X..X..X..X..X.. X..X..X..X..X..X..X..X..X..X..X..X..X..X.. X..X..X..X..X..X..X..X..X..X..X..X..X..X..'],
		[165, 30, 'X....X.....X....X.....X....X.....X....X... X....X.....X....X.....X....X.....X....X... X....X.....X....X.....X....X.....X....X... X....X.....X....X.....X....X.....X....X...'],
		[165, 10, 'X...............X................X........ X...............X................X........ ................X...............X......... X...............X................X........'],
		[165, null, 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX']
	])('%i Hz at %s', (hertz, rate, pattern) => {
		const pace = new FramePace();
		let start = 5000;
		let i = 0;
		const drawn = jumps.map(jump => {
			start += jump;

			return Array.from({length: Math.ceil(hertz / 4)}, () => pace.take(start + i++ * 1000 / hertz + (i % 3 - 1) * 0.4, rate) ? 'X' : '.').join('');
		});

		expect(drawn.join(' ')).toBe(pattern);
	});
});

test('the first frame, and one after the clock was set back, have no gap: nobody takes them for a late one', () => {
	const pace = new FramePace();

	pace.take(5000, SmoothRate);
	expect(pace.gap).toBe(0);
	pace.take(5017, SmoothRate);
	expect(pace.gap).toBe(17);
	pace.take(100, SmoothRate);
	expect(pace.gap).toBe(0);
});

describe('getRate', () => {
	const facts = {isPhone: true, isHome: false, isPaused: false, isEntering: false, isBuilding: false};

	it('leaves computers alone', () => {
		expect(getRate({...facts, isPhone: false})).toBeNull();
		expect(getRate({...facts, isPhone: false, isPaused: true, isHome: true})).toBeNull();
	});

	it('limits the game, also while the map is being built', () => {
		expect(getRate(facts)).toBe(PhoneRate);
		expect(getRate({...facts, isBuilding: true})).toBe(PhoneRate);
	});

	it('is sixty in the game only, when the player wants it (#1006)', () => {
		expect(getRate({...facts, isSmooth: true})).toBe(SmoothRate);
		expect(getRate({...facts, isSmooth: false})).toBe(PhoneRate);
		expect(getRate({...facts, isSmooth: true, isHome: true})).toBe(IdleRate);
		expect(getRate({...facts, isSmooth: true, isPaused: true})).toBe(IdleRate);
		expect(getRate({...facts, isSmooth: true, isEntering: true})).toBeNull();
		expect(getRate({...facts, isSmooth: true, isPhone: false})).toBeNull();
	});

	it('rests on the home page and in a pause, but not while loading', () => {
		expect(getRate({...facts, isHome: true})).toBe(IdleRate);
		expect(getRate({...facts, isHome: true, isPaused: true, isBuilding: true})).toBe(IdleRate);
		expect(getRate({...facts, isHome: true, isBuilding: true})).toBeNull();
		expect(getRate({...facts, isEntering: true})).toBeNull();
	});
});

describe('getFreeTime', () => {
	const beat = 1000 / 30;

	it('is the work of a frame with time to spare', () => {
		expect(getFreeTime(beat, {code: 9, card: 12})).toBe(12);
		expect(getFreeTime(beat, {code: 9, card: null})).toBe(9);
	});

	it('is the frame itself when it came late', () => {
		expect(getFreeTime(50, {code: 9, card: 45})).toBe(50);
		expect(getFreeTime(50, {code: 9, card: null})).toBe(50);
	});

	it('is neither fast nor slow on the beat with much work', () => {
		const rate = 1000 / getFreeTime(beat, {code: 18, card: 32});

		expect(rate).toBeGreaterThan(40);
		expect(rate).toBeLessThan(55);
	});
});

describe('covers', () => {
	it('draws nothing under a full one, a third under a panel, all without', () => {
		const [map, panel] = [{}, {}];
		const count = (): number => Array.from({length: 30}, () => covers.wantsPicture()).filter(Boolean).length;

		expect(count()).toBe(30);
		covers.set(panel, 'part');
		expect(count()).toBe(10);
		covers.set(map, 'all');
		expect(count()).toBe(0);
		covers.set(map, null);
		covers.set(panel, null);
		expect(count()).toBe(30);
	});
});
