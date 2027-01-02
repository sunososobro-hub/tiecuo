import {chooseSea, SeaConfig as sea} from "./seaState";

describe('which sea there is (#1293)', () => {
	it('is the one of config.json, or the one the address asks for', () => {
		expect(chooseSea('', sea)).toEqual({state: {...sea.states[sea.state], most: sea.most}, isLive: true, isLight: false});
		expect(chooseSea('?sea=big', sea).state.windSpeed).toBe(sea.states.big.windSpeed);
		expect(chooseSea('?sea=calm,light', sea)).toEqual({state: {...sea.states.calm, most: sea.most}, isLive: false, isLight: true});
		expect(chooseSea('?sea=nonsense', sea).state).toEqual(chooseSea('', sea).state);
		expect(chooseSea('?sea=off', sea)).toBeNull();
		expect(chooseSea('', {...sea, on: false})).toBeNull();
	});

	it('is the real one unless another is asked for', () => {
		const isLive = (search: string, settings = sea, isDriven = false): boolean => chooseSea(search, settings, isDriven).isLive;

		expect(['', '?sea=light', '?mode=relax&nostats=1'].map(search => isLive(search))).toEqual([true, true, true]);
		expect(['?sea=calm', '?sea=big', '?sea=big,live'].map(search => isLive(search))).toEqual([false, false, false]);
		expect(['', '?sea=live'].map(search => isLive(search, {...sea, live: false}))).toEqual([false, false]);
	});

	it('is the same every day for what measures and takes pictures', () => {
		expect(chooseSea('', sea, true)).toEqual({...chooseSea('', sea), isLive: false});
		expect(chooseSea('?sea=live', sea, true)).toEqual(chooseSea('', sea));
	});

	it('has all the numbers, and a limit one can still swim in', () => {
		for (const state of Object.values(sea.states)) {
			expect(Object.keys(state).sort()).toEqual(['fetch', 'swellFrom', 'swellHeight', 'swellPeriod', 'windFrom', 'windSpeed']);
			expect(Object.values(state).every(Number.isFinite)).toBe(true);
		}

		expect(sea.most).toBeLessThanOrEqual(5);
	});
});
