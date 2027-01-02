import {share} from "../ledger";
import {pickLook, pickLooks} from "./looks";
import {getMembers} from "./patrol";
import {getSurvival} from "./survival";

/** As Crowd.lookOf with the twelve there are on a phone */
const Looks = 12;
const lookOf = (id: string): number => Math.floor(share(`${id} look`) * Looks);

test('of a patrol no two look the same, in any game, and on both visits they are the same people', () => {
	for (let seed = 0; seed < 400; seed++) {
		const members = getMembers(getSurvival(), seed * 7919);
		const looks = pickLooks(members, lookOf);

		expect(new Set(looks).size).toBe(members.length);
		expect(pickLooks(members, lookOf)).toEqual(looks);
		// the one who talks is called by a name that goes with the face
		expect(looks[0]).toBe(lookOf(members[0]));
	}
});

test('a line before a shop: as many faces as there are, and only then one twice', () => {
	const ids = Array.from({length: Looks + 2}, (_, i) => `line a ${i}`);
	const looks = pickLooks(ids, lookOf);

	expect(new Set(looks.slice(0, 8)).size).toBe(8);
	expect(looks.slice(0, 8)).not.toEqual(ids.slice(0, 8).map(lookOf));
	expect(looks.every(look => look >= 0 && look < Looks)).toBe(true);
	expect(pickLook('x', [0], () => 0)).toBe(0);
});
