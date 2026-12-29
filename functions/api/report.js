// Problem reports (#826): Cloudflare Pages Function on the same D1 as the zombie list (binding BOARD), in a table of its
// own (pm_report). The rules are partmoor's (/partmoor/server/report.js); what may be stored is in reportFields.
// Nothing can be read back from here: `node tools/reports.mjs` (docs/report.md).
import {report} from '../../partmoor/server/report.js';
import {cleanReport} from '../../src/lib/report/reportFields';

export function onRequest({request, env}) {
	return report(request, env.BOARD, {game: 'tiecuo', clean: cleanReport, shotBytes: 150000});
}
