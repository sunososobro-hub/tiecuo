import {readFileSync} from 'node:fs';
import '../../../partmoor/grime.js';
import {Materials} from '~/lib/game/tuning';

const config = JSON.parse(readFileSync('src/resources/config.json', 'utf8'));

it.each([['wallGrime', 'wall'], ['groundGrime', 'ground']] as const)('%s: the usual numbers, and those of the site, are partmoor\'s', (group, part) => {
	const {color: [red, green, blue], ...rest} = Partmoor.GRIME[part] as {color: number[]};

	expect(Materials[group]).toEqual({red, green, blue, ...rest});
	expect(config.materials[group]).toEqual(Materials[group]);
});
