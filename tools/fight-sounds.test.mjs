// Which sounds a blow makes. Run: node tools/fight-sounds.test.mjs
import assert from 'node:assert';
import {readFileSync} from 'node:fs';

const {FIGHT, blowSounds} = await import('data:text/javascript;base64,' + readFileSync(new URL('../src/street/sounds.js', import.meta.url)).toString('base64'));
assert.deepStrictEqual(blowSounds(null, false, null), ['swing']);
assert.deepStrictEqual(blowSounds('球棒', false, {felled: true}), ['swing', 'thud', 'fall']);
assert.deepStrictEqual(blowSounds('菜刀', false, {felled: false}), ['swing', 'slash']);
assert.deepStrictEqual(blowSounds('手槍', true, null), ['shot']);
for (const name of ['swing', 'thud', 'slash', 'fall', 'shot', 'empty', 'bitten']) assert.ok(FIGHT[name]?.length, name);
console.log('fight sounds ok');
