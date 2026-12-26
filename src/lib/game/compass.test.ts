import {compassMarks} from "./compass";

describe('compassMarks', () => {
	it('facing north puts north in the middle, east right, west left', () => {
		const marks = compassMarks(0);
		const at = (label: string): number => marks.find(m => m.label === label)?.at;

		expect(at('北')).toBe(0);
		expect(at('東')).toBe(1);
		expect(at('西')).toBe(-1);
		expect(at('南')).toBeUndefined();
		expect(marks.find(m => m.label === '北')?.isNorth).toBe(true);
	});

	it('facing east centres east and slides north to the left edge', () => {
		const marks = compassMarks(90);
		const at = (label: string): number => marks.find(m => m.label === label)?.at;

		expect(at('東')).toBe(0);
		expect(at('北')).toBe(-1);
		expect(at('南')).toBe(1);
	});

	it('wraps around past 360 and below 0', () => {
		expect(compassMarks(350).find(m => m.label === '北')?.at).toBeCloseTo(10 / 90);
		expect(compassMarks(-10).find(m => m.label === '北')?.at).toBeCloseTo(10 / 90);
	});

	it('marks come out left to right', () => {
		const ats = compassMarks(200).map(m => m.at);

		expect(ats).toEqual([...ats].sort((a, b) => a - b));
	});
});
