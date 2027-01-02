// What kind of district each place in Taiwan is in, 區 市 鎮 or 鄉, on a coarse grid: src/resources/townKinds.json (mapmoor#162).
//   node tools/town-kinds.mjs        after src/resources/taiwanTowns.json has changed
// The borders themselves are 440 KB and too much for every worker; here they only move a threshold a little, and a square of 2 km is enough
import fs from 'node:fs';
const root = new URL('../src/resources/', import.meta.url), {transform: {scale, translate}, objects, arcs} = JSON.parse(fs.readFileSync(new URL('taiwanTowns.json', root)));
const Size = 0.02, [west, south, east, north] = [118.1, 21.88, 122.14, 26.42], Letters = {區: 'd', 市: 'c', 鎮: 't', 鄉: 's'};
const lines = arcs.map(arc => { let x = 0, y = 0; return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]); });
const ring = parts => parts.flatMap((i, k) => { const line = i < 0 ? lines[~i].slice().reverse() : lines[i]; return k === 0 ? line : line.slice(1); });
const towns = objects.towns.geometries.map(({type, arcs: parts, properties: [, town]}) => ({letter: Letters[town.at(-1)], rings: (type === 'Polygon' ? [parts] : parts).flatMap(polygon => polygon.map(ring))}));
const isIn = (lon, lat, rings) => rings.reduce((inside, r) => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside; return inside; }, false);
const columns = Math.round((east - west) / Size), rows = [];
for (let j = 0; j < Math.round((north - south) / Size); j++) {
	const row = Array.from({length: columns}, (_, i) => towns.find(({rings}) => isIn(west + (i + 0.5) * Size, south + (j + 0.5) * Size, rings))?.letter ?? '.').join('');
	rows.push(row.replace(/(.)\1+/g, (run, letter) => run.length + letter).replace(/\d*\.$/, ''));
}
fs.writeFileSync(new URL('townKinds.json', root), JSON.stringify({west, south, size: Size, rows}) + '\n');
console.log(rows.length, 'rows,', JSON.stringify(rows).length, 'bytes');
