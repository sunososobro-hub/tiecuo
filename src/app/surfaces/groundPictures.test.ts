import * as fs from 'fs';
import {GroundPictures, readGroundPictures, Widths} from "./groundPictures";

const plain = readGroundPictures(undefined);

test('a phone with room keeps the land in full, one with little memory does not', () => {
	expect(plain.land).toEqual({weak: 256, medium: 512, computer: 512});
	// some seventy pictures: not all of them larger
	expect(plain.paving).toEqual({weak: 256, medium: 256, computer: 512});
});

test('the file says the same as the game without it, and only widths that can be halved', () => {
	const told = JSON.parse(fs.readFileSync('src/resources/config.json', 'utf8')).groundPictures;

	expect(told).toEqual(plain);
	expect(GroundPictures).toEqual(plain);

	for (const set of Object.values<Record<string, number>>(told)) {
		expect(Object.values(set).every(width => Widths.includes(width))).toBe(true);
	}
});

test('a line that makes no sense changes nothing, a good one beside it counts', () => {
	expect(readGroundPictures({land: {weak: 512, medium: 300, computer: '512'}, paving: null})).toEqual({
		...plain, land: {weak: 512, medium: 512, computer: 512}
	});
});
