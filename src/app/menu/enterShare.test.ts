import {getEnterShare, isStuck} from './enterShare';

const all = {engine: true, standing: true, tiles: 1, people: true};

test('the cover goes only when the street is there (#734)', () => {
	expect(getEnterShare(all)).toBe(1);

	for (const missing of [{engine: false}, {standing: false}, {tiles: 0.9}, {people: false}]) {
		expect(getEnterShare({...all, ...missing})).toBeLessThan(1);
	}

	expect(getEnterShare({...all, tiles: 0.5})).toBeLessThan(getEnterShare({...all, tiles: 0.75}));
});

test('a tile that never comes does not keep the cover up for ever', () => {
	expect(isStuck(40000, 29000, true)).toBe(false);
	expect(isStuck(40000, 30000, true)).toBe(true);
	expect(isStuck(40000, 40000, false)).toBe(false);
	expect(isStuck(180000, 0, false)).toBe(true);
});
