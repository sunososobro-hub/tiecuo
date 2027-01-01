// TEMPORARY (mapmoor#69): what scan69.test.ts found, before and after. node summary.mjs before.jsonl after.jsonl > summary.md
import fs from 'fs';

const Limit = 0.5;
const read = file => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
const [before, ...afters] = process.argv.slice(2).map(read);
const Names = ['改後', '改後＋埋到頂樓下（mapmoor 8358738）'];
const key = b => `${b.kind}:${b.kind === 'map' ? b.id : `${b.lat.toFixed(6)},${b.lon.toFixed(6)}`}`;
const by = new Map(before.filter(b => !b.error).map(b => [key(b), b]));
const out = [];
const at = b => `${b.lat.toFixed(5)},${b.lon.toFixed(5)}`;
const row = (b, change) => `| ${b.kind}${b.kind === 'map' ? ` way ${b.id}` : ''}${b.shop || b.sign ? ' 店面' : ''} | ${at(b)} | ${b.floor.toFixed(2)} | ${b.front.toFixed(2)} | ${(b.front - b.floor).toFixed(2)} | ${(b.max - b.min).toFixed(2)} | ${change ?? ''} | ${b.walls !== undefined ? b.walls.toFixed(1) : b.upper !== undefined ? `${b.upper} 層上` : ''} |`;

for (const [name, list] of [['dev', before], ...afters.map((list, i) => [Names[i], list])]) {
	const all = list.filter(b => !b.error);
	const errors = list.filter(b => b.error);
	const road = all.filter(b => b.front !== null);
	const buried = road.filter(b => b.front - b.floor > Limit).sort((a, b) => (b.front - b.floor) - (a.front - a.floor));
	const floating = road.filter(b => b.floor - b.front > Limit).sort((a, b) => (b.floor - b.front) - (a.floor - a.front));
	out.push(`## ${name}`, '', `${all.length} 棟（地圖房子 ${all.filter(b => b.kind === 'map').length}、零件屋 ${all.filter(b => b.kind === 'part').length}），臨路 ${road.length}；圖磚錯誤 ${errors.length}。`,
		`- 臨路側地面高過一樓 > ${Limit} m（被蓋住）：**${buried.length}**（地圖房子 ${buried.filter(b => b.kind === 'map').length}、零件屋 ${buried.filter(b => b.kind === 'part').length}；店面 ${buried.filter(b => b.shop || b.sign).length}）`,
		`- 一樓高過臨路側地面 > ${Limit} m（懸空）：**${floating.length}**（地圖房子 ${floating.filter(b => b.kind === 'map').length}、零件屋 ${floating.filter(b => b.kind === 'part').length}；店面 ${floating.filter(b => b.shop || b.sign).length}）`, '');

	for (const [title, items] of [['被蓋住最嚴重', buried], ['懸空最嚴重', floating]]) {
		out.push(`### ${title}（前 20）`, '', '| 哪棟 | 座標 | 一樓 m | 臨路地面 m | 臨路−一樓 | 底下坡差 | dev 一樓 | 牆高 m |', '|---|---|---|---|---|---|---|---|');
		out.push(...items.slice(0, 20).map(b => row(b, name !== 'dev' ? by.get(key(b))?.floor.toFixed(2) : '')), '');
	}
}

process.stdout.write(out.join('\n') + '\n');
