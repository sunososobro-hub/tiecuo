// Write the sounds that the game makes on the spot (src/street/sounds.js) as WAV files, ready for the model library.
//   node tools/export_sounds.mjs <folder>
// Each is played by partmoor's `sound` itself into an offline context, so the files sound the same. Needs playwright.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const out = process.argv[2], src = path.join(import.meta.dirname, '../src/street');
assert.ok(out, 'usage: node tools/export_sounds.mjs <folder>');
const require = createRequire(import.meta.url);
const {chromium} = require('playwright');
const code = fs.readFileSync(path.join(src, 'sounds.js'), 'utf8').replace(/^export /gm, '') + '\nglobalThis.sounds = {FIGHT, GROUND, DOORS};';
const browser = await chromium.launch(), page = await browser.newPage();
await page.addScriptTag({content: fs.readFileSync(path.join(src, 'partmoor/sound.js'), 'utf8')});
await page.addScriptTag({content: code});

const results = await page.evaluate(async () => {
	const RATE = 44100, {FIGHT, GROUND, DOORS} = globalThis.sounds;
	// the same "random" noise every time
	let seed = 1;
	Math.random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
	const render = async (seconds, make) => {
		let context;
		const sound = Partmoor.createSound({volume: 1, maxPerSecond: 1e9, Context: function () {
			context = new OfflineAudioContext(1, Math.ceil(RATE * seconds), RATE);
			Object.defineProperty(context, 'state', {value: 'running'});
			// the game compresses when it plays the file: not twice
			context.createDynamicsCompressor = () => Object.assign(context.createGain(), {threshold: {}, ratio: {}});
			return context;
		}});
		sound.start();
		make(sound);
		return (await context.startRendering()).getChannelData(0);
	};
	const list = [];
	for (const [floor, s] of Object.entries(GROUND)) list.push([`step_${floor}`, s.seconds + .05, sound => sound.noise(s)]);
	const all = [...Object.entries(FIGHT).map(([name, parts]) => [`fight_${name}`, parts]), ...Object.entries(DOORS)];
	for (const [name, parts] of all) {
		const seconds = Math.max(...parts.map(([, n]) => (n.after || 0) + (n.attack || .003) + n.seconds)) + .05;
		list.push([name, seconds, sound => parts.forEach(([make, n]) => sound[make](n))]);
	}
	list.push(['wind_gust', 3.5, sound => sound.noise({type: 'bandpass', from: 450, to: 700, q: .8, attack: 1.2, seconds: 2.2, volume: .06})]);
	list.push(['wind_loop', 4, sound => sound.hum({frequency: 260, volume: .09})]);
	list.push(['air_loop', 4, sound => sound.hum({type: 'bandpass', frequency: 900, q: .5, volume: .015})]);

	const done = [];
	for (const [name, seconds, make] of list) {
		let data = await render(seconds, make);
		// the noise behind a hum repeats every 3 s: cut exactly one turn of it, after the fade-in, and it loops without a seam
		if (name.endsWith('_loop')) data = data.slice(RATE / 2, RATE / 2 + 3 * RATE);
		done.push([name, RATE, Array.from(data)]);
	}
	return done;
});
await browser.close();

fs.mkdirSync(out, {recursive: true});
for (const [name, rate, data] of results) {
	const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
	assert.ok(peak > .001 && peak <= 1, `${name}: peak ${peak}`);
	const wav = Buffer.alloc(44 + data.length * 2);
	wav.write('RIFF', 0); wav.writeUInt32LE(36 + data.length * 2, 4); wav.write('WAVEfmt ', 8);
	wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24);
	wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(data.length * 2, 40);
	data.forEach((v, i) => wav.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
	fs.writeFileSync(path.join(out, name + '.wav'), wav);
	console.log(name, (data.length / rate).toFixed(2) + 's', 'peak', peak.toFixed(3));
}
