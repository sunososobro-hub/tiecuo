// The first day in the right order, the clock and the neighbours' lines. Run: node tools/story.test.mjs
import {readFileSync} from 'node:fs'; import assert from 'node:assert';
const {createStory, clock, lineFor, DAY, EVENTS} = await import('data:text/javascript;base64,' + readFileSync(new URL('../src/street/story.js', import.meta.url)).toString('base64'));
const seen = [], story = createStory({news: (kind, text) => seen.push(text), event: name => seen.push(name)});
for (let i = 0; i < (DAY + 30) * 20; i++) story.update(.05);
assert.equal(seen.length, EVENTS.reduce((n, e) => n + !!e.news + !!e.event, 0)); assert.match(seen[0], /機場/);
for (const [a, b] of [['worried', 'returnee'], ['returnee', 'careful_home'], ['careful_home', 'night'], ['night', 'dead']]) assert(seen.indexOf(a) >= 0 && seen.indexOf(a) < seen.indexOf(b), a + ' before ' + b);
assert.equal(clock(0), '第 1 天 08:00'); assert.equal(clock(DAY), '第 2 天 19:00');
assert.equal(clock(DAY * 1.15), '第 2 天 00:00'); assert.equal(clock(DAY * 1.3), '第 2 天 05:00');
assert.equal(clock(DAY * 2), '第 3 天 19:00'); assert.equal(clock(DAY * 2.15), '第 3 天 00:00'); assert.equal(story.stage(), 2);
for (const p of [{seed: 3}, {seed: 4, careful: true}, {seed: 5, lines: 'cut'}, {seed: 6, lines: 'returnee'}]) for (const at of [0, 1, 2]) { const one = lineFor(p, at); assert(one && lineFor(p, at) !== one); }
console.log('story ok');
