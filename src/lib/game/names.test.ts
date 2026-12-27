import {nameOf} from "./names";
import {getHouseholds} from "./households";

const family = Array.from({length: 200}, (_, id) => getHouseholds({id, area: 90, levels: 3})).flat()
	.find(({residents}) => residents.length >= 5).residents.map(({id}) => id);

it('one household has one surname, but for the one who married in, and no name twice', () => {
	const names = family.map(id => nameOf(id, 'female', 0.5));

	expect(new Set(names.filter((_, member) => member !== 1).map(name => name[0])).size).toBe(1);
	expect(new Set(names).size).toBe(names.length);
	expect(family.map(id => nameOf(id, 'female', 0.5))).toEqual(names);
});

it('surnames are about as common as they are in Taiwan', () => {
	const names = Array.from({length: 5000}, (_, i) => nameOf(`1/${i}/0/0`, 'male', 0.9));
	const of = (surname: string): number => names.filter(name => name[0] === surname).length / names.length;

	expect(names.every(name => name.length === 3)).toBe(true);
	expect(of('陳')).toBeGreaterThan(0.09);
	expect(of('陳')).toBeLessThan(0.16);
	expect(of('戴')).toBeLessThan(0.02);
});
