// Makes src/app/world/landmarks/outlines.json: the ground each landmark takes (#1459). Again after a landmark is added, moved, turned or
// drawn anew (outlines.test.ts says so when its file changed):
//   node tools/landmark-outlines.mjs [address of a game that has the landmarks, https://dev.tiecuo.pages.dev]     Needs playwright and the network
// The models in landmarks-enc are not public: they are only read inside the page, which opens them as it does for a player, and nothing but
// the outline comes out. Those beside the line of the train are read from here
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url), file = path => new URL(`../${path}`, import.meta.url);
const {getOutline} = require('./outline.js');
const site = (process.argv[2] ?? 'https://dev.tiecuo.pages.dev').replace(/\/$/, '');
const target = file('src/app/world/landmarks/outlines.json'), made = {}, models = {};
const hash = path => createHash('sha256').update(fs.readFileSync(file(path))).digest('hex');
const keep = (name, path, rings) => {
	made[name] = rings;
	models[name] = hash(path);
	console.log(name, rings.map(ring => `${ring.length} corners`).join(', '));
};

// where they stand, from the lists the game has
const list = fs.readFileSync(file('src/app/world/landmarks/list.ts'), 'utf8'), tower = fs.readFileSync(file('src/app/world/landmarks/taipei101.ts'), 'utf8');
const [, lat101, lon101] = tower.match(/Tower = \{lat: ([\d.]+), lon: ([\d.]+)\}/);
const places = [['taipei_101', +lat101, +lon101], ...[...list.matchAll(/drawn\('(\w+)', ([\d.]+), ([\d.]+)/g)].map(([, name, lat, lon]) => [name, +lat, +lon])];

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const browser = await chromium.launch({
	executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
for (const [name, lat, lon] of places) {
	const page = await browser.newPage({viewport: {width: 320, height: 180}});
	await page.addInitScript(fs.readFileSync(file('tools/systems-probe.js'), 'utf8'));
	await page.addInitScript(`${fs.readFileSync(file('tools/outline.js'), 'utf8')};window.getOutline = getOutline;`);
	await page.goto(`${site}/?nostats=1&debug&day=1#${lat},${lon},5,0,40`, {waitUntil: 'domcontentloaded'});
	const rings = await page.waitForFunction(([lat, lon]) => {
		const {systemManager} = Object.values(window.gameSystems ?? {})[0] ?? {}, world = [...systemManager?.systems.values() ?? []].find(one => one?.world?.isGroup)?.world;
		const earth = 6378137, scale = 1 / Math.cos(lat * Math.PI / 180), count = group => group.children.reduce((sum, mesh) => sum + mesh.geometry.index.count, 0);
		const [x, z] = [earth * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)), lon * Math.PI / 180 * earth];
		const groups = world?.children.filter(({isGroup, position, children}) => (
			isGroup && Math.hypot(position.x - x, position.z - z) < 1 && children[0]?.geometry?.index && children[0].geometry.attributes.color
		)) ?? [];
		// the near and the far model: both have to be there to tell them apart
		if (groups.length < 2) return null;
		const corners = [];
		for (const {geometry: {index, attributes: {position}}} of groups.reduce((a, b) => count(b) > count(a) ? b : a).children)
			for (const i of index.array) corners.push(position.array[i * 3] / scale, position.array[i * 3 + 1] / scale, position.array[i * 3 + 2] / scale);
		return window.getOutline(corners);
	}, [lat, lon], {timeout: 300000, polling: 2000});
	keep(name, `src/resources/landmarks-enc/${name}.glb.enc`, await rings.jsonValue());
	await page.close();
}
await browser.close();

for (const {name, decks} of JSON.parse(fs.readFileSync(file('src/resources/landmarks/index.json'), 'utf8')).landmarks) {
	if (decks) continue;
	// as readShapes of src/lib/scenery/landmarks.ts does
	const path = `src/resources/landmarks/${name}.bin.gz`, data = zlib.gunzipSync(fs.readFileSync(file(path)));
	const length = data.readUint32LE(0), {vertices} = JSON.parse(data.subarray(4, 4 + length).toString()), corners = new Array(vertices * 3);
	for (let axis = 0; axis < 3; axis++)
		for (let i = 0, sum = 0; i < vertices; i++) corners[i * 3 + axis] = (sum += data.readInt32LE(4 + length + (axis * vertices + i) * 4)) / 100;
	keep(name, path, getOutline(corners));
}

const write = (to, all) => fs.writeFileSync(to, `{\n${Object.entries(all).map(([name, value]) => `\t${JSON.stringify(name)}: ${JSON.stringify(value)}`).join(',\n')}\n}\n`);

write(target, made);
// apart from them, for the test alone: what each was made from is nothing a player downloads
write(file('tools/landmark-outlines.json'), models);
