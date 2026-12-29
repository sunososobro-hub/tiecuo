// The zombie list (#801): Cloudflare Pages Function on D1 (binding BOARD). The rules of a list are partmoor's
// (_lib/partmoor-board.js, a copy of partmoor server/board.js: do not edit it here)
import {board} from '../_lib/partmoor-board.js';
import {guard} from '../_lib/partmoor-guard.js';
import {BoardGame, fromScore, isNameAllowed, isPossible, MostInfected, toScore} from '../../src/lib/game/infectionScore';

export const config = {
	games: {
		[BoardGame]: {
			best: 'high',
			range: [toScore(1, 1e6), toScore(MostInfected, 0)],
			// no less time has passed than the game says it took
			seconds: score => fromScore(score).seconds,
			again: true
		}
	},
	top: 20,
	// a game may be taken up again days later
	keepHours: 24 * 90,
	allowName: isNameAllowed
};

export async function onRequest({request, env}) {
	// the day's lid on the free quota, shared by every game of the account (partmoor docs/quota.md)
	const no = await guard(request, env.BOARD, {game: 'tiecuo', what: 'board', perMinute: 60, perDay: 5000});

	if (no) return no;

	if (request.method === 'POST') {
		const body = await request.clone().json().catch(() => null);

		if (body?.do === 'score' && !isPossible(body.score)) {
			return new Response('{"error":"score"}', {status: 400, headers: {'content-type': 'application/json'}});
		}
	}

	return board(request, env.BOARD, config);
}
