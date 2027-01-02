// The rule of the performance gate (tools/perfgate.mjs, issue #744)
interface Lap {
	textures: number;
	geometry: number;
	targets: number;
}

import * as fs from 'fs';

const {compare, findGrowth, findOverCap, judgeDownload, MostMemory, Parts, pickParts}: {
	compare(base: object, now: object): string[];
	findGrowth(laps: Lap[]): string | null;
	findOverCap(where: 'bundled' | 'online', kinds: Lap): string | null;
	judgeDownload(limits: Record<string, number>, next: Record<string, number>, before: Record<string, number>): {worse: string[]; known: string[]};
	MostMemory: {bundled: number; online: number};
	Parts: Record<string, string[]>;
	pickParts(only?: string): string[];
} = require('../../tools/perfgate-compare.js');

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

test('memory over the most is named, with no slack (#883)', () => {
	const at = (mb: number): Lap => ({textures: mb - 40, geometry: 20, targets: 20});

	expect(findOverCap('online', at(MostMemory.online))).toBeNull();
	expect(findOverCap('online', at(MostMemory.online + 1))).toBe(
		`memory with online models: ${MostMemory.online + 1} MB, over the most of ${MostMemory.online} MB (textures ${MostMemory.online - 39}, geometry 20, targets 20)`
	);
	expect(findOverCap('bundled', at(MostMemory.bundled + 0.5))).toContain('with bundled models');
});

test('the parts that CI runs side by side leave nothing of the base out (#1104)', () => {
	const whole = JSON.parse(fs.readFileSync('tools/perfgate-base.json', 'utf8'));

	expect(Object.values(Parts).flat().sort()).toEqual(Object.keys(whole).sort());
	expect(pickParts()).toEqual(['views', 'walk', 'online']);
	expect(pickParts('memory')).toEqual(['walk', 'online']);
	expect(pickParts('views')).toEqual(['views']);
	expect(() => pickParts('wlak')).toThrow('wlak');
});

const limits = {codeKB: 1809, assetsKB: 105852};

test('a pull request that puts the download over is held, as #1255 would have been', () => {
	const {worse, known} = judgeDownload(limits, {codeKB: 2098, assetsKB: 105852}, {codeKB: 1949, assetsKB: 105852});

	expect(worse).toEqual(['download codeKB: 1809 -> 2098 (+289, +16.0%), 1949 without this pull request']);
	expect(known).toEqual([]);
});

test('the download has a tenth of slack, no more and no less', () => {
	const before = {codeKB: 1809, assetsKB: 105852};

	expect(judgeDownload(limits, {codeKB: 1989, assetsKB: 116437}, before).worse).toEqual([]);
	expect(judgeDownload(limits, {codeKB: 1990, assetsKB: 116438}, before).worse).toHaveLength(2);
});

test('what was over already holds nobody else, unless they add to it', () => {
	const over = {codeKB: 2098, assetsKB: 105852};

	expect(judgeDownload(limits, {codeKB: 2108, assetsKB: 105852}, over)).toEqual({worse: [], known: [expect.stringContaining('codeKB')]});
	expect(judgeDownload(limits, {codeKB: 2130, assetsKB: 105852}, over).worse).toHaveLength(1);
});

test('without the sizes of main nothing that is over gets through', () => {
	expect(judgeDownload(limits, {codeKB: 2098, assetsKB: 105852}, {}).worse).toHaveLength(1);
});
