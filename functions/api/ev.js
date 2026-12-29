// Anonymous play counts (#839): Cloudflare Pages Function on D1 (binding BOARD, the list's database, tables of its own).
// The counting is partmoor's (_lib/partmoor-stats.js, a copy of partmoor server/stats.js: do not edit it here).
// How to read the numbers: docs/stats.md
import {collect} from '../_lib/partmoor-stats.js';
import {Steps} from '../../src/app/playStats';

export function onRequest({request, env}) {
	return collect(request, env.BOARD, {games: ['tiecuo'], events: ['step', 'stay'], steps: [...Steps]});
}
