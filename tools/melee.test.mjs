// Stamina, reach and falling. Run: node tools/melee.test.mjs
import {readFileSync} from 'node:fs'; import assert from 'node:assert';
const {BLOW, createFighter, reached, strike} = await import('data:text/javascript;base64,' + readFileSync(new URL('../src/street/melee.js', import.meta.url)).toString('base64'));
const arms = createFighter(); assert(arms.swing()); assert(!arms.swing(), 'no second blow before the arms are back');
let n = 1; while (arms.stamina >= BLOW.cost) { arms.update(BLOW.rest + .01); assert(arms.swing()); n++; }
arms.update(BLOW.rest + .01); assert(!arms.swing(), 'out of breath'); assert(n >= 4); for (let i = 0; i < 200; i++) arms.update(.05); assert.equal(arms.stamina, 100);
const me = {x: 0, y: 0, z: 0, yaw: 0}, dead = (x, z, more) => ({x, z, y: 0, dead: true, ...more});
const front = dead(0, -1), behind = dead(0, 1), far = dead(0, -3), living = {x: 0, z: -.5, y: 0};
assert.equal(reached(me, [behind, far, living, front]), front); assert.equal(reached(me, [behind, far, living]), null); assert.equal(reached(me, [front], () => false), null);
assert(!strike(front)); assert(front.stun > 0); assert(!strike(front)); assert(strike(front)); assert.equal(reached(me, [front]), null);
console.log('melee ok');
