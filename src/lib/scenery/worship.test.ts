import * as fs from 'fs';
import * as path from 'path';
import {TempleConfig} from "./temple";
import {drawLot, getNearDeity, getTurn, throwJiao} from "./worship";

const Resources = path.join(__dirname, '../../resources');
const read = (file: string): any => JSON.parse(fs.readFileSync(path.join(Resources, file), 'utf8'));

describe('worship at the temple of the island', () => {
	it('can be done before any of the four, and not at the door', () => {
		for (const [x, deity] of [[-2.05, 'puxian'], [-0.58, 'guanyin'], [0.77, 'dizang'], [2.12, 'wenshu']] as const) {
			expect(getNearDeity(x, -0.5)?.deity).toBe(deity);
		}

		expect(getNearDeity(0, 2.5)).toBeNull();
		expect(Object.keys(TempleConfig.worship.deities)).toHaveLength(4);
	});

	it('throws all three answers', () => {
		const answer = (...values: number[]): string => throwJiao(() => values.shift()).result;

		expect([answer(0, 0.9), answer(0.9, 0), answer(0, 0), answer(0.9, 0.9)]).toEqual(['sheng', 'sheng', 'xiao', 'yin']);
	});

	it('draws from the hundred poems, four lines each', () => {
		const {poems} = read('reserved/temple/fortunes.json');

		expect(poems).toHaveLength(100);
		expect(poems.every((lines: string[]) => lines.length === 4)).toBe(true);
		expect([drawLot(() => 0, 100), drawLot(() => 0.9999999, 100)]).toEqual([1, 100]);
	});

	it('has its sounds from the library, with a bundled copy', () => {
		const files = read('libraryFiles.json');

		for (const {path: sound} of Object.values(TempleConfig.worship.sounds)) {
			expect(files[sound]).toBeTruthy();
		}
	});

	it('turns the short way', () => {
		expect(getTurn(3, -3)).toBeCloseTo(Math.PI * 2 - 6);
	});
});
