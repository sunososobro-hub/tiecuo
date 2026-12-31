// Anonymous play counts (#839): Cloudflare Pages Function on D1 (binding BOARD, the list's database, tables of its own).
// The counting is partmoor's (_lib/partmoor-stats.js, a copy of partmoor server/stats.js: do not edit it here).
// When each visit reached each step is this game's own (_lib/visit-path.js, #872).
// How to read the numbers: docs/stats.md, docs/funnel.md
import {collect} from '../_lib/partmoor-stats.js';
import {guard} from '../_lib/partmoor-guard.js';
import {keepPath} from '../_lib/visit-path.js';
import {Buttons, Parts, Steps} from '../../src/app/playStats';

const buttons = new Set(Buttons);
const parts = new Set(Parts);
// partmoor keeps so many names for an event a day and lumps the rest together
const labels = Math.max(50, Buttons.length);

// partmoor checks the names of events, not of buttons (#909): made-up ones are taken out before it sees them
async function knownOnly(request) {
	const raw = await request.text();
	let text = raw;

	try {
		const body = JSON.parse(raw);

		if (Array.isArray(body?.ev)) {
			body.ev = body.ev.filter(one => !Array.isArray(one) ||
				((one[0] !== 'btn' || buttons.has(one[1])) && (one[0] !== 'part' || parts.has(one[1]))));
			text = JSON.stringify(body);
		}
	} catch {
		// not JSON: partmoor drops it
	}

	return {method: request.method, headers: request.headers, cf: request.cf, text: async () => text};
}

const games = ['tiecuo'];

export async function onRequest({request, env}) {
	const no = await guard(request, env.BOARD, {game: 'tiecuo', what: 'ev', perMinute: 120, perDay: 8000});

	if (no) return no;

	// the copy is taken first: a body can be read only once
	const path = keepPath(request.clone(), env.BOARD, games);
	const [, answer] = await Promise.all([
		path,
		knownOnly(request).then(known => collect(known, env.BOARD,
			{games, events: ['step', 'stay', 'fail', 'recovered', 'btn', 'part'], steps: [...Steps], labels}))
	]);

	return answer;
}
