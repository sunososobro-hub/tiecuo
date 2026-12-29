// Problem reports (#826): Cloudflare Pages Function on the same D1 as the zombie list (binding BOARD), in a table of its
// own (pm_report). The rules are partmoor's (/partmoor/server/report.js); what may be stored is in reportFields.
// Nothing can be read back from here: `node tools/reports.mjs` (docs/report.md).
import {report} from '../../partmoor/server/report.js';
import {guard} from '../_lib/partmoor-guard.js';
import {cleanReport} from '../../src/lib/report/reportFields';

export async function onRequest({request, env}) {
	const no = await guard(request, env.BOARD, {game: 'tiecuo', what: 'report', perMinute: 30, perDay: 1000});

	if (no) return no;

	return report(request, env.BOARD, {game: 'tiecuo', clean: cleanReport, shotBytes: 150000});
}
