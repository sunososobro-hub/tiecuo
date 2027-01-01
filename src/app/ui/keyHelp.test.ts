import {getKeys} from './keyHelp';

const caps = (mode: Parameters<typeof getKeys>[0], isWalking = true, canFly = false): string[] =>
	getKeys(mode, isWalking, canFly).map(([cap]) => cap);

describe('the keys of the pause menu', () => {
	it('offers reloading only where there is a gun', () => {
		expect(caps('zombie')).toContain('R');
		expect(caps('relax')).not.toContain('R');
	});

	it('names the moves of the dead, each key once', () => {
		const keys = caps('infect');

		expect(keys).toEqual(expect.arrayContaining(['T', 'H', '按住 G', 'M']));
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('says how to fly only where one can', () => {
		expect(caps('zombie', false)).toEqual([]);
		expect(caps('zombie', false, true)).toContain('F / Tab');
	});
});
