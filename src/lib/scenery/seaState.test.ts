import {chooseSea, SeaConfig as sea} from "./seaState";

describe('which sea there is (#1293)', () => {
	it('is the one of config.json, or the one the address asks for', () => {
		expect(chooseSea('', sea)).toEqual({state: {...sea.states[sea.state], most: sea.most}, isLight: false});
		expect(chooseSea('?sea=big', sea).state.windSpeed).toBe(sea.states.big.windSpeed);
		expect(chooseSea('?sea=calm,light', sea)).toEqual({state: {...sea.states.calm, most: sea.most}, isLight: true});
		expect(chooseSea('?sea=nonsense', sea).state).toEqual(chooseSea('', sea).state);
		expect(chooseSea('?sea=off', sea)).toBeNull();
		expect(chooseSea('', {...sea, on: false})).toBeNull();
	});

	it('has all the numbers, and a limit one can still swim in', () => {
		for (const state of Object.values(sea.states)) {
			expect(Object.keys(state).sort()).toEqual(['fetch', 'swellFrom', 'swellHeight', 'swellPeriod', 'windFrom', 'windSpeed']);
			expect(Object.values(state).every(Number.isFinite)).toBe(true);
		}

		expect(sea.most).toBeLessThanOrEqual(5);
	});
});
