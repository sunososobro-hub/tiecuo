// The rule of the performance gate (tools/perfgate.mjs, issue #744)
interface Lap {
	textures: number;
	geometry: number;
	targets: number;
}

const {compare, findGrowth}: {compare(base: object, now: object): string[]; findGrowth(laps: Lap[]): string | null} = require('../../tools/perfgate-compare.js');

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

const walk = (...textures: number[]): Lap[] => textures.map(mb => ({textures: mb, geometry: 20, targets: 20}));

test('memory that comes late or wavers is no growth (#786)', () => {
	expect(findGrowth(walk(175, 175, 175, 175, 175, 175, 181))).toBeNull();
	expect(findGrowth(walk(175, 185, 185, 191, 191, 191, 191))).toBeNull();
	expect(findGrowth(walk(181, 181.2, 181.4, 181.6, 181.8, 182, 182.2))).toBeNull();
	expect(findGrowth(walk(181, 190, 181, 190, 181, 190, 181))).toBeNull();
});

test('memory that grows with nearly every lap is named', () => {
	expect(findGrowth(walk(181, 183, 185, 187, 189, 191, 193))).toBe(
		'memory keeps growing on the same ground: +12.0 MB in 6 laps, more in 6 of them (textures 181 -> 193, geometry 20 -> 20, targets 20 -> 20)'
	);
	expect(findGrowth(walk(181, 183, 183, 185, 187, 187, 189))).toContain('+8.0 MB');
});
