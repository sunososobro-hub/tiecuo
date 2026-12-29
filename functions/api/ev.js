// Anonymous play counts (#839): Cloudflare Pages Function on D1 (binding BOARD, the list's database, tables of its own).
// The counting is partmoor's (_lib/partmoor-stats.js, a copy of partmoor server/stats.js: do not edit it here).
// When each visit reached each step is this game's own (_lib/visit-path.js, #872).
// How to read the numbers: docs/stats.md, docs/funnel.md
import {collect} from '../_lib/partmoor-stats.js';
import {keepPath} from '../_lib/visit-path.js';
import {Steps} from '../../src/app/playStats';

const games = ['tiecuo'];

export async function onRequest({request, env}) {
	// the copy is taken first: a body can be read only once
	const [, answer] = await Promise.all([
		keepPath(request.clone(), env.BOARD, games),
		collect(request, env.BOARD, {games, events: ['step', 'stay', 'fail', 'recovered'], steps: [...Steps]})
	]);

	return answer;
}
