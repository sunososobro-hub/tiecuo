import {cellKey, daysAway, fateOf, fell, herdSize, Ledger, readLedger, touch, unhurt} from "./ledger";
import {applyTuning, Tuning} from "./tuning";

const key = cellKey(24.9137, 121.1457);

// the rules of the outbreak are tried with living people about (the shares of #431)
beforeEach(() => applyTuning({start: {hotDead: 0.55, homeDead: 0.15, ruralDead: 0.05}}));

it('as it comes nobody is alive, also on a page saved with living people (#499)', () => {
	const ledger: Ledger = {[key]: {day: 0, bitten: 0.01, dead: 0.15, gone: 0.1}};
	applyTuning();

	for (const day of [0, 5]) {
		for (const at of [key, 'fresh']) {
			const page = touch(ledger, at, day);
			expect(page.bitten).toBe(0);
			expect(unhurt(page)).toBeCloseTo(0, 6);
			expect(Array.from({length: 100}, (_, i) => fateOf(page, `n${i}`)).every(fate => fate === 'dead')).toBe(true);
		}
	}
});

it('the same day gives the same page, however one got there', () => {
	const often: Ledger = {};

	for (let day = 1; day <= 30; day++) {
		touch(often, key, day);
	}

	const once: Ledger = {};
	touch(once, key, 30.7);
	expect(once[key]).toEqual(often[key]);
});

it('the world gets worse while one is away, with no limit, and some are left', () => {
	const ledger: Ledger = {};
	const early = {...touch(ledger, key, 3)};
	const late = touch(ledger, key, 40);

	expect(unhurt(late)).toBeLessThan(unhurt(early));
	const end = {...touch(ledger, key, 1e7)};
	expect(end.day).toBe(1e7);
	expect(unhurt(end)).toBeGreaterThan(0.09);
	expect(end.dead).toBeLessThan(0.001);
});

it('a month in: thick at stations, thin in the country, past two in five in the second month (#431)', () => {
	const dead = (kind: 'hot' | 'home' | 'rural', day: number): number => touch({}, key, day, kind).dead;

	expect(dead('hot', 0)).toBeGreaterThanOrEqual(0.5);
	expect(dead('home', 0)).toBeCloseTo(0.15, 1);
	expect(dead('rural', 0)).toBeLessThan(0.06);
	expect(0.15 * dead('hot', 0) + 0.7 * dead('home', 0) + 0.15 * dead('rural', 0)).toBeCloseTo(0.2, 1);
	expect(dead('home', 30)).toBeGreaterThan(0.38);
});

it('shares stay a whole', () => {
	const ledger: Ledger = {};

	for (let day = 1; day < 200; day++) {
		const {bitten, dead, gone} = touch(ledger, key, day);
		expect(bitten + dead + gone).toBeLessThanOrEqual(1 + 1e-9);
		expect(Math.min(bitten, dead, gone)).toBeGreaterThanOrEqual(0);
	}
});

it('a clock turned back changes nothing', () => {
	const ledger: Ledger = {};
	const page = {...touch(ledger, key, 20)};

	expect(touch(ledger, key, 2)).toEqual(page);
	expect(daysAway(5000, 1000)).toBe(0);
	expect(daysAway(0, (Tuning.game.awaySecondsPerDay * 1000) * 3)).toBe(3);
});

it('neighbours share their fate with the page', () => {
	const page = {day: 5, bitten: 0.2, dead: 0.3, gone: 0.1};
	const fates = Array.from({length: 1000}, (_, i) => fateOf(page, `n${i}`));
	const part = (fate: string): number => fates.filter(other => other === fate).length / 1000;

	expect(part('dead')).toBeCloseTo(0.4, 1);
	expect(part('bitten')).toBeCloseTo(0.2, 1);
	expect(herdSize(page)).toBe(12);
	fell(page);
	expect(page.dead).toBeLessThan(0.3);
});

it('a saved book reads the same, and damage is left out', () => {
	const ledger: Ledger = {};
	touch(ledger, key, 9);

	expect(readLedger(JSON.parse(JSON.stringify(ledger)))).toEqual(ledger);
	expect(readLedger({a: {day: 'x'}})).toEqual({});
});
