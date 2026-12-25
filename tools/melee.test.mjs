// Stamina, reach and falling. Run: node tools/melee.test.mjs
import {readFileSync} from 'node:fs'; import assert from 'node:assert';
const {BLOW, WEAPONS, stash, take, createFighter, reached, strike} = await import('data:text/javascript;base64,' + readFileSync(new URL('../src/street/melee.js', import.meta.url)).toString('base64'));
const arms = createFighter(); assert(arms.swing()); assert(!arms.swing(), 'no second blow before the arms are back');
let n = 1; while (arms.stamina >= BLOW.cost) { arms.update(BLOW.rest + .01); assert(arms.swing()); n++; }
arms.update(BLOW.rest + .01); assert(!arms.swing(), 'out of breath'); assert(n >= 4); for (let i = 0; i < 200; i++) arms.update(.05); assert.equal(arms.stamina, 100);
const me = {x: 0, y: 0, z: 0, yaw: 0}, dead = (x, z, more) => ({x, z, y: 0, dead: true, ...more});
const front = dead(0, -1), behind = dead(0, 1), far = dead(0, -3), living = {x: 0, z: -.5, y: 0};
assert.equal(reached(me, [behind, far, living, front]), front); assert.equal(reached(me, [behind, far, living]), null); assert.equal(reached(me, [front], () => false), null);
assert(!strike(front)); assert(front.stun > 0); assert(!strike(front)); assert(strike(front)); assert.equal(reached(me, [front]), null);
const rooms = [{type: '廚房', level: 0}, {type: '臥室', level: 1}, {type: '臥室', level: 2}, {type: '浴室', level: 0}]; stash(rooms, 2);
assert.deepEqual(rooms.map(r => r.weapon), ['菜刀', '球棒', undefined, undefined]);
let held = take(rooms[0], null); assert.equal(held, '菜刀'); assert.equal(rooms[0].weapon, null); assert.equal(take(rooms[0], held), '菜刀');
held = take(rooms[1], held); assert.equal(held, '球棒'); assert.equal(rooms[1].weapon, '菜刀', 'what was held stays there'); assert.equal(take(rooms[3], null), null);
assert.equal(reached(me, [dead(0, -1.8)]), null); assert(reached(me, [dead(0, -1.8)], undefined, WEAPONS.球棒), 'a bat reaches further');
const other = dead(0, -1); assert(!strike(other, WEAPONS.球棒)); assert(strike(other, WEAPONS.菜刀), 'two armed blows put it down');
console.log('melee ok');
