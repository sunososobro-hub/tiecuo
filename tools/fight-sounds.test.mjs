// Which sounds a blow makes. Run: node tools/fight-sounds.test.mjs
import assert from 'node:assert';
import {readFileSync} from 'node:fs';

const {FIGHT, blowSounds, takeOf, reloadSounds} = await import('data:text/javascript;base64,' + readFileSync(new URL('../src/street/sounds.js', import.meta.url)).toString('base64'));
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
console.log('fight sounds ok');
