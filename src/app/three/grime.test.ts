import {readFileSync} from 'node:fs';
import '../../../partmoor/grime.js';
import {Materials} from '~/lib/game/tuning';

const config = JSON.parse(readFileSync('src/resources/config.json', 'utf8'));

it.each([['wallGrime', 'wall'], ['groundGrime', 'ground']] as const)('%s: the usual numbers, and those of the site, are partmoor\'s', (group, part) => {
	const {color: [red, green, blue], ...rest} = Partmoor.GRIME[part] as {color: number[]};

	// footPatchy is the game's own
	expect(Materials[group]).toEqual({red, green, blue, ...rest, ...(part === 'wall' ? {footPatchy: 0.7} : {})});
	expect(config.materials[group]).toEqual(Materials[group]);
});
