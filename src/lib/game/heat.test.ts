import {about, Cries, farWords, findLead, Heat, sureness, zones} from "./heat";
import {createHuman} from "./infection";
import {createIsland, findCell, getCentre, Island, People} from "./island";
import MathUtils from "../math/MathUtils";

const half = (): number => 0.5;
const middle = (i: number): {x: number; z: number} => {
	const {lat, lon} = getCentre(i);
	const {x, y} = MathUtils.degrees2meters(lat, lon);

	return {x, z: y};
};

test('the big map has one number for each part, all of the living in them, in place', () => {
	const {live} = createIsland();
	const all = zones(live);

	expect(all.reduce((sum, {people}) => sum + people, 0)).toBe(People);
	expect(all.length).toBeLessThan(40);
	expect(all[0].people).toBeGreaterThanOrEqual(all[all.length - 1].people);

	// none lies over another
	all.forEach((a, i) => all.slice(i + 1).forEach(b => {
		expect(Math.abs(a.c - b.c) >= Heat.apart[0] || Math.abs(a.r - b.r) >= Heat.apart[1]).toBe(true);
	}));

	const one = live.map((_, i) => i === 7 ? 3 : 0);
	expect(zones(one)).toEqual([{c: Island.cells[7][0] + 0.5, r: Island.cells[7][1] + 0.5, people: 3}]);
	expect(zones(live.map(() => 0))).toEqual([]);
});

test('a number says only about how many', () => {
	expect([3, 9, 12, 96, 118, 140].map(about)).toEqual([0, 0, 10, 100, 100, 150]);
});

test('the fewer are left, the surer the signs', () => {
	expect([People, 51, 50, 26, 25, 11, 10, 1].map(sureness)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
	expect(farWords(318, 1, true)).toBe('');
	expect(farWords(318, 2, true)).toBe('約 300 公尺');
	expect(farWords(1260, 2, false)).toBe('約 1,300 公尺');
	expect(farWords(318, 3, true)).toBe('約 320 公尺');
	// the middle of a cell is no better known than that
	expect(farWords(318, 3, false)).toBe('約 300 公尺');
	expect(farWords(4, 3, true)).toBe('10 公尺內');
});

test('the arrow leads to somebody near, else to the chosen one, else to the nearest cell with any', () => {
	const live = createIsland().live.map((_, i) => i === 7 || i === 200 ? 1 : 0);
	const from = middle(9);
	const near = createHuman({x: from.x + 30, z: from.z}, 0, half);
	const chosen = {x: from.x + 500, z: from.z};

	expect(findLead([near], live, from, chosen)).toEqual({x: near.x, z: near.z, isPerson: true});
	expect(findLead([], live, from, chosen)).toEqual({...chosen, isPerson: false});
	expect(findLead([], live, from)).toEqual({...middle(7), isPerson: false});
	expect(findLead([], live.map(() => 0), from)).toBeNull();
});

test('a cry lights its cell and its place for a moment, and only a bite is a cry', () => {
	const cries = new Cries();
	cries.watch([5, 5, 5], [5, 4, 6], 10);
	expect([...cries.byCell(10)]).toEqual([[1, 1]]);
	expect(cries.byCell(10 + Heat.cry / 2).get(1)).toBeCloseTo(0.5);
	expect(cries.byCell(10 + Heat.cry).size).toBe(0);

	cries.add({x: 1, z: 2}, findCell(22.66045, 121.47445), 20);
	cries.add({x: 3, z: 4}, -1, 21);
	expect(cries.inPerson(21)).toEqual([{x: 1, z: 2, fresh: 0.5}, {x: 3, z: 4, fresh: 1}]);
	expect(cries.byCell(21).size).toBe(1);
	expect(cries.inPerson(40)).toEqual([]);
});
