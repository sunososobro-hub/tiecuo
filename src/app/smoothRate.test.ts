import {FramePace, getFreeTime, SmoothRate} from "./framePace";
import {KeepUp, ScreenBeat, SmoothMode} from "./smoothRate";
import Config from "./Config";
import {makeSettingsMatchSchema} from "./settings/SettingsUtils";

/** A small clock, the same in every run: uneven by at most 0.4 ms */
const unrest = (i: number): number => (i % 3 - 1) * 0.4;

/** Times of the screen's frames, starting anywhere */
const screen = (hertz: number, seconds: number): number[] => Array.from({length: hertz * seconds}, (_, i) => 5000 + i * 1000 / hertz + unrest(i));

/** The game on such a screen. `work` is how long its page takes for the frame drawn at this time: the screen's frames in it are never asked about */
function play(mode: SmoothMode, times: number[], work: (time: number) => number = (): number => 5, isBusy: (time: number) => boolean = (): boolean => false): {drawn: number[]; fellAt: number} {
	const pace = new FramePace();
	const drawn: number[] = [];
	let until = -Infinity;
	let fellAt: number = null;

	for (const time of times) {
		if (time < until) {
			continue;
		}

		mode.see(time);

		if (pace.take(time, mode.isOn ? SmoothRate : 30)) {
			drawn.push(time);
			until = time + work(time);

			if (mode.tick(pace.gap, isBusy(time))) {
				fellAt ??= time;
			}
		}
	}

	return {drawn, fellAt};
}

const on = (): SmoothMode => {
	const mode = new SmoothMode();
	mode.want(true);

	return mode;
};
const gaps = (times: number[]): number[] => times.slice(1).map((time, i) => time - times[i]);

describe('sixty frames (#1006)', () => {
	test.each([[60, 60], [90, 45], [120, 60], [144, 48], [165, 55]])('on a screen of %i Hz are %i even ones', (hertz, rate) => {
		const mode = on();
		const {drawn, fellAt} = play(mode, screen(hertz, 60));

		expect(Math.abs(drawn.length - rate * 60)).toBeLessThanOrEqual(1);
		gaps(drawn).forEach(gap => expect(Math.abs(gap - 1000 / rate)).toBeLessThan(1));
		expect(mode.limit).toBe(rate);
		// what this screen cannot show is not the phone's fault
		expect(fellAt).toBeNull();
	});

	test.each([59.9, 60.2, 119.7, 120.4])('no frame is left out where the screen is a little off: %f Hz', hertz => {
		const {drawn} = play(on(), Array.from({length: Math.floor(hertz * 60)}, (_, i) => i * 1000 / hertz));

		gaps(drawn).forEach(gap => expect(Math.abs(gap - 1000 / 60)).toBeLessThan(0.2));
	});

	it('goes on with a screen that changes its pace, and never more than sixty', () => {
		const mode = on();
		const times: number[] = [];
		let time = 0;

		for (const hertz of [60, 120, 90, 120, 60]) {
			for (let i = 0; i < hertz * 20; i++) {
				times.push(time += 1000 / hertz);
			}
		}

		const {drawn, fellAt} = play(mode, times);

		gaps(drawn).forEach(gap => expect(gap).toBeGreaterThan(16));
		gaps(drawn).forEach(gap => expect(gap).toBeLessThan(25.1));
		expect(fellAt).toBeNull();
	});

	it('does not hurry after a frame that took long', () => {
		let hitches = 0;
		const {drawn} = play(on(), screen(120, 10), time => time > 9000 && !hitches++ ? 200 : 5);

		gaps(drawn).forEach(gap => expect(gap).toBeGreaterThan(15));
		expect(gaps(drawn).filter(gap => gap > 20)).toHaveLength(1);
	});
});

describe('ScreenBeat', () => {
	it('does not take a slow page for a slow screen', () => {
		const beat = new ScreenBeat();

		for (let i = 0; i < 200; i++) {
			beat.see(i * 1000 / 30);
		}

		expect(beat.beat).toBeCloseTo(1000 / 60);
	});
});

describe('back to thirty', () => {
	test.each([60, 90, 120, 144, 165])('when it is too slow for a while, once and for good: %i Hz', hertz => {
		const mode = on();
		const slow = play(mode, screen(hertz, 40), () => 30);

		expect(slow.fellAt).toBeGreaterThan(5000 + 10000);
		expect(slow.fellAt).toBeLessThan(5000 + 20000);
		expect(mode.isOn).toBe(false);
		expect(mode.hasFallen).toBe(true);
		expect(mode.limit).toBe(30);

		// all is well again: it stays
		const {drawn} = play(mode, screen(hertz, 60));
		expect(mode.isOn).toBe(false);
		expect(Math.abs(drawn.length - 30 * 60)).toBeLessThanOrEqual(hertz / 30);
	});

	it('also when only some of the frames are late', () => {
		// every third takes two
		let i = 0;
		expect(play(on(), screen(60, 60), () => ++i % 3 ? 5 : 20).fellAt).not.toBeNull();
	});

	it('not for the few that a good phone misses', () => {
		// 58 of 60
		let i = 0;
		expect(play(on(), screen(60, 300), () => ++i % 30 ? 5 : 20).fellAt).toBeNull();
	});

	it('not while the map is being built, however long', () => {
		expect(play(on(), screen(60, 120), () => 45, () => true).fellAt).toBeNull();
		// again and again, with the frames after it slow as well
		const isBuilding = (time: number): boolean => time % 10000 < 6000;
		expect(play(on(), screen(60, 300), time => time % 10000 < 6500 ? 45 : 5, isBuilding).fellAt).toBeNull();
	});

	it('not for single hitches or a hidden tab', () => {
		expect(play(on(), screen(60, 300), time => time % 5000 < 17 ? 400 : 5).fellAt).toBeNull();
		expect(play(on(), screen(60, 300), time => time % 5000 < 17 ? 3000 : 5).fellAt).toBeNull();
	});

	it('gets another try when the player turns it off and on, not by asking for it twice', () => {
		const mode = on();
		play(mode, screen(60, 40), () => 30);
		mode.want(true);
		expect(mode.isOn).toBe(false);
		mode.want(false);
		mode.want(true);
		expect(mode.isOn).toBe(true);
		expect(mode.note).toContain('退回過');
	});

	it('is told once', () => {
		const keepUp = new KeepUp();
		const mode = on();
		let told = 0;

		for (let i = 0; i < 3000; i++) {
			told += mode.tick(33, false) ? 1 : 0;
			keepUp.tick(16.7, 1000 / 60, false);
		}

		expect(told).toBe(1);
	});
});

test('without it nothing is different', () => {
	const mode = new SmoothMode();
	const {drawn} = play(mode, screen(60, 60), () => 45);

	expect(drawn.length).toBeGreaterThan(0);
	expect(mode.beat).toBe(1000 / 30);
	expect(mode.limit).toBe(30);
	expect(mode.note).toBe('固定 30，沒有退回過');
	expect(mode.hasFallen).toBe(false);
});

describe('getFreeTime with half the time', () => {
	const sixty = 1000 / 60;

	it('is the same share of the time there is', () => {
		for (const [gap, code, card] of [[1, 0.2, 0.4], [1, 0.5, 0.9], [1.5, 0.5, 0.9], [2, 0.3, null]]) {
			const ask = (beat: number): number => getFreeTime(gap * beat, {code: code * beat, card: card && card * beat}, beat);

			expect(ask(sixty)).toBeCloseTo(ask(1000 / 30));
		}
	});

	it('does not call a steady sixty slow, nor rich in time when it is not', () => {
		// a real phone: 11.5 ms of code, 13.1 of the graphics card
		const rate = 1000 / getFreeTime(sixty, {code: 11.5, card: 13.1}, sixty);

		expect(rate).toBeGreaterThan(40);
		expect(rate).toBeLessThan(55);
	});
});

describe('「自動」 by default (#1026)', () => {
	const kept = (statusValue?: string): string =>
		makeSettingsMatchSchema(statusValue ? {smooth: {statusValue}} : {}, Config.SettingsSchema).smooth.statusValue;

	it('is what a new player gets, and one who kept the old switch', () => {
		expect(kept()).toBe('auto');
		expect(kept('on')).toBe('auto');
		// the old default, saved along with any other setting
		expect(kept('off')).toBe('auto');
	});

	it('keeps a fixed thirty chosen by hand', () => {
		expect(kept('30')).toBe('30');
	});

	it('says in the record what happened', () => {
		const mode = on();
		expect(mode.note).toBe('自動，沒有退回過');
		play(mode, screen(60, 40), () => 30);
		expect(mode.note).toBe('自動，60 撐不住，退回過');
		mode.want(false);
		expect(mode.note).toBe('固定 30，退回過');
	});

	it('falls back once on a phone that saves power and draws thirty at most', () => {
		const mode = on();
		const {drawn, fellAt} = play(mode, screen(30, 120));

		expect(fellAt).not.toBeNull();
		expect(mode.isOn).toBe(false);
		gaps(drawn).forEach(gap => expect(Math.abs(gap - 1000 / 30)).toBeLessThan(1));
	});
});
