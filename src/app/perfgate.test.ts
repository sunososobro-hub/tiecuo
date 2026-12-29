// The rule of the performance gate (tools/perfgate.mjs, issue #744)
const {compare}: {compare(base: object, now: object): string[]} = require('../../tools/perfgate-compare.js');

const base = {street: {draws: 100, triangles: 1000}};

test('the same and up to a tenth more pass', () => {
	expect(compare(base, base)).toEqual([]);
	expect(compare(base, {street: {draws: 110, triangles: 900}})).toEqual([]);
});

test('more than a tenth over is named with how much', () => {
	expect(compare(base, {street: {draws: 111, triangles: 1000}})).toEqual(['street draws: 100 -> 111 (+11, +11.0%)']);
});

test('a number that was not measured fails', () => {
	expect(compare(base, {street: {draws: 100}})).toEqual(['street triangles: not measured']);
});
