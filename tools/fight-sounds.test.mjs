// Which sounds a blow makes. Run: node tools/fight-sounds.test.mjs
import assert from 'node:assert';
import {readFileSync} from 'node:fs';

const {FIGHT, CUTS, cutWav, blowSounds, takeOf, reloadSounds, roundOff} = await import('data:text/javascript;base64,' + readFileSync(new URL('../src/street/sounds.js', import.meta.url)).toString('base64'));
assert.deepStrictEqual(blowSounds(null, false, null), ['swing']);
assert.deepStrictEqual(blowSounds('球棒', false, {felled: true}), ['swing', 'thud', 'fall']);
assert.deepStrictEqual(blowSounds('菜刀', false, {felled: false}), ['swing', 'slash']);
assert.deepStrictEqual(blowSounds('手槍', true, null), ['shot']);
assert.deepStrictEqual(blowSounds('手槍', true, {felled: false}), ['shot', 'hit_body']);
assert.deepStrictEqual(blowSounds('步槍', true, {felled: true}), ['rifle', 'hit_body', 'fall']);
assert.ok(takeOf('hit_head').pitch > 0);
assert.deepStrictEqual(takeOf('empty'), {});
assert.deepStrictEqual(reloadSounds(1.5).map(one => one[1]), ['load', 'load', 'rifle_cock']);
assert.ok(reloadSounds(1.5).every(([after]) => after < 1.5));
for (const name of ['hit_body', 'hit_head', 'load', 'swing', 'thud', 'slash', 'fall', 'shot', 'empty', 'bitten']) assert.ok(FIGHT[name]?.length, name);
// the shots of a burst: pieces of recordings (#571), each a file of its own that starts at once and ends in silence
assert.ok(CUTS.smg.length >= 4);
for (const [name, from, seconds] of CUTS.smg) {
	const file = readFileSync(new URL(`../src/resources/library/${name}.wav`, import.meta.url)), cut = new DataView(cutWav(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), from, seconds));
	const n = cut.getUint32(40, true) / 2, at = i => Math.abs(cut.getInt16(44 + i * 2, true)), peak = Math.max(...Array.from({length: n}, (_, i) => at(i)));
	assert.ok(Math.abs(n / cut.getUint32(24, true) - seconds) < .01, name);
	assert.ok(peak > 20000 && at(n - 1) < 50, `${name} ${from}`);
	assert.ok(Array.from({length: Math.round(n * .3)}, (_, i) => at(i)).some(v => v > 20000), `${name} ${from} starts late`);
}
// nothing leaves the game above 1, and what is not loud stays as it is (#597)
for (let x = 0; x <= 4; x += .01) assert.ok(roundOff(x) < 1 && roundOff(-x) === -roundOff(x) && (x > .7 || roundOff(x) === x));
console.log('fight sounds ok');
