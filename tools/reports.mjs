// The problem reports (#826), counted: node tools/reports.mjs  (needs wrangler signed in to the account; docs/report.md)
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const Sql = {
	// there is no clock on the server: old lines also go whenever somebody looks
	clear: days => `DELETE FROM pm_report WHERE at<${Date.now() - days * 86400e3}`,
	kinds: 'SELECT kind,count(*) n,min(at) first,max(at) last FROM pm_report GROUP BY kind ORDER BY n DESC,last DESC LIMIT 50',
	cards: "SELECT coalesce(json_extract(data,'$.gpu'),'?') gpu,count(*) n FROM pm_report GROUP BY 1 ORDER BY n DESC",
	latest: 'SELECT code,at,note,data,length(shot) shot FROM pm_report ORDER BY at DESC LIMIT 10'
};

const when = at => new Date(at + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

function ask(sql) {
	const out = execFileSync('npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'tin-board', '--remote', '--json', '--command', sql], {encoding: 'utf8'});

	return JSON.parse(out.slice(out.indexOf('[')))[0].results;
}

/** Writes the picture of one report outside this public repository */
export function saveShot(code, picture, folder = tmpdir()) {
	const repo = fileURLToPath(new URL('..', import.meta.url));

	if (!path.relative(repo, path.resolve(folder)).startsWith('..')) {
		throw new Error('玩家的截圖不要放進公開庫：換一個資料夾');
	}

	const file = path.join(folder, `report-${code}.jpg`);
	writeFileSync(file, Buffer.from(picture.split(',')[1], 'base64'));

	return file;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	const [what, code, folder] = process.argv.slice(2);

	if (what === 'shot') {
		if (!/^[2-9A-Z]{6}$/.test(code ?? '')) {
			throw new Error('node tools/reports.mjs shot 編號 [資料夾]');
		}

		const [row] = ask(`SELECT shot FROM pm_report WHERE code='${code}'`);
		console.log(row?.shot ? saveShot(code, row.shot, folder) : '這件沒有截圖');
		process.exit(0);
	}

	ask(Sql.clear(60));
	console.log('== 同樣的問題算一筆（件數｜最早｜最晚｜錯誤｜晶片｜版本） ==');
	ask(Sql.kinds).forEach(r => console.log(`${r.n}｜${when(r.first)}｜${when(r.last)}｜${r.kind}`));
	console.log('\n== 各晶片件數 ==');
	ask(Sql.cards).forEach(r => console.log(`${r.n}｜${r.gpu}`));
	console.log('\n== 最近 10 件 ==');
	ask(Sql.latest).forEach(r => console.log(`${r.code}｜${when(r.at)}｜${r.shot ? '有截圖｜' : ''}${r.note}\n  ${r.data}`));
}
