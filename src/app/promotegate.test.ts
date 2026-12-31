// The rule of the gate before main (tools/promotegate.mjs, issue #993)
import * as fs from 'fs';
import * as path from 'path';

interface Look {
	cover: number;
	light: number;
	detail: number;
	black: number;
}

interface Verdict {
	worse: string[];
	accepted: string[];
	check(measure: string, live: number, next: number, allowed?: number, slack?: number): void;
}

const {AllowedEnter, createVerdict, findSwaps, judgePictures, judgeShots, pairEnters, pairTimes, pictureSize, weigh, withBeside}: {
	AllowedEnter: {share: number; seconds: number};
	createVerdict(accepted?: object): Verdict;
	pairEnters(live: number[], next: number[]): {live: number; next: number};
	findSwaps(live: object, next: object): string[][];
	judgePictures(verdict: Verdict, name: string, live: Look, next: Look): void;
	judgeShots(verdict: Verdict, live: Look, next: Look): void;
	pairTimes(live: object[], next: object[], frames: string, what: string): {live: number; next: number; ratios: number[]};
	pictureSize(data: Buffer): number[] | null;
	weigh(file: string, data: Buffer): {triangles: number; picturesMB: number; downloadKB: number};
	withBeside(file: string, has: (file: string) => boolean): string[];
} = require('../../tools/promotegate-compare.js');

const resources = path.join(__dirname, '../resources');

test('the same and up to a tenth more than live pass, more is named', () => {
	const verdict = createVerdict();

	verdict.check('a', 100, 100);
	verdict.check('a', 100, 110);
	verdict.check('a', 100, 40);
	expect(verdict.worse).toEqual([]);
	verdict.check('a', 100, 112);
	verdict.check('b', 0, 5);
	expect(verdict.worse).toEqual(['a: 100 -> 112 (+12.0%)', 'b: 0 -> 5 (+5)']);
});

test('what was not measured holds the promotion', () => {
	const verdict = createVerdict({a: {most: 100, why: '#1'}});

	verdict.check('a', 100, NaN);
	expect(verdict.worse).toEqual(['a: not measured']);
});

test('an accepted cost passes up to its number, and only with a reason', () => {
	const verdict = createVerdict({a: {most: 130, why: '#1'}, b: {most: 130}});

	verdict.check('a', 100, 125);
	expect(verdict.worse).toEqual([]);
	expect(verdict.accepted).toHaveLength(1);
	verdict.check('a', 100, 131);
	verdict.check('b', 100, 125);
	expect(verdict.worse).toHaveLength(2);
});

test('a swap is another file under a name both versions use', () => {
	const live = {models: {uncle: 'a.glb', bench: 'b.glb', later: 'c.glb'}, assets: {roof: {file: 'r.webp'}}, notWired: ['later']};
	const next = {models: {uncle: {path: 'a2.glb'}, bench: 'b.glb', later: 'c2.glb', added: 'd.glb'}, assets: {roof: {file: 'r2.webp'}}, notWired: ['later']};

	expect(findSwaps(live, next)).toEqual([['uncle', 'a.glb', 'a2.glb'], ['roof', 'r.webp', 'r2.webp']]);
});

test('the copies beside a model count with it', () => {
	const there = ['x/uncle_dead.webp', 'x/uncle_far.glb', 'x/uncle_v2.glb'];

	expect(withBeside('x/uncle.glb', file => there.includes(file))).toEqual(['x/uncle.glb', 'x/uncle_far.glb', 'x/uncle_dead.webp']);
	expect(withBeside('x/roof.webp', () => true)).toEqual(['x/roof.webp']);
});

test('weighs a model and a picture of the library', () => {
	const model = (file: string): Buffer => {
		const json = Buffer.from(file);
		const head = Buffer.alloc(20);

		head.writeUInt32LE(json.length, 12);

		return Buffer.concat([head, json, Buffer.alloc(8)]);
	};
	const gltf = {accessors: [{count: 300}, {count: 90}], meshes: [{primitives: [{indices: 0, attributes: {POSITION: 1}}, {attributes: {POSITION: 1}}, {mode: 1, attributes: {POSITION: 1}}]}]};

	expect(weigh('a.glb', model(JSON.stringify(gltf))).triangles).toBe(130);

	const picture = fs.readFileSync(path.join(resources, 'images/favicon.png'));
	const [width, height] = pictureSize(picture);

	expect(weigh('a.png', picture).picturesMB).toBeCloseTo(width * height * 4 * 4 / 3 / 1048576);
	expect(pictureSize(Buffer.alloc(40))).toBeNull();
});

const look: Look = {cover: 0.16, light: 0.34, detail: 0.024, black: 0};
const judge = (change: Partial<Look>): string[] => {
	const verdict = createVerdict();

	judgePictures(verdict, 'uncle', look, {...look, ...change});

	return verdict.worse;
};

test('a picture that is gone, blurred, black or of another size is worse; another look is not', () => {
	expect(judge({light: 0.3, detail: 0.033})).toEqual([]);
	expect(judge({cover: 0})).toEqual(['uncle: nothing to be seen in the picture of the new file']);
	expect(judge({detail: 0.012})[0]).toMatch(/^uncle picture detail/);
	expect(judge({light: 0.1})[0]).toMatch(/^uncle picture light/);
	expect(judge({cover: 0.3})[0]).toMatch(/^uncle picture cover/);
	expect(judge({black: 0.4})[0]).toMatch(/^uncle picture black/);
});

test('a view that went dark or empty is worse', () => {
	const verdict = createVerdict();

	judgeShots(verdict, look, look);
	expect(verdict.worse).toEqual([]);
	judgeShots(verdict, look, {...look, light: 0.01, detail: 0.001, black: 1});
	expect(verdict.worse).toHaveLength(3);
});

test('time is compared round by round, so a slow spell of the machine counts for both', () => {
	const rounds = (...times: number[]): object[] => times.map(all => ({drawn: [{all}, {all}, {all}]}));

	expect(pairTimes(rounds(100, 200, 100), rounds(105, 210, 105), 'drawn', 'all').ratios.map(ratio => +ratio.toFixed(2))).toEqual([1.05, 1.05, 1.05]);
});

test('every accepted cost says why', () => {
	const accepted: Record<string, {most?: number; why?: string}> = JSON.parse(fs.readFileSync(path.join(__dirname, '../../tools/promotegate-accept.json'), 'utf8'));

	for (const one of Object.values(accepted)) {
		expect(one.why).toMatch(/#\d+/);
	}
});

test('the way in is red only when slower by more than a tenth and more than half a second', () => {
	const judge = (live: number[], next: number[]): string[] => {
		const verdict = createVerdict(), time = pairEnters(live, next);
		verdict.check('enter seconds', time.live, time.next, AllowedEnter.share, AllowedEnter.seconds);
		return verdict.worse;
	};

	// one slow run of five does not decide
	expect(judge([17, 17, 19, 17, 17], [17, 24, 19, 17, 17])).toEqual([]);
	// more than a tenth, less than half a second
	expect(judge([3, 3, 3], [3.4, 3.4, 3.4])).toEqual([]);
	expect(judge([17, 17, 17], [20, 20, 20])).toEqual(['enter seconds: 17 -> 20 (+17.6%)']);
	// a run that never got in
	expect(judge([17, 17, 17], [17, null, 17])).toEqual(['enter seconds: not measured']);
});
