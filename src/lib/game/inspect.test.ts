import {CutNeighbours, neighbourWound} from "./inspect";

it('a bite shows as a bite, and some others have a plain cut', () => {
	expect(neighbourWound(true, 0.9)).toBe('bite');
	expect(neighbourWound(false, CutNeighbours / 2)).toBe('cut');
	expect(neighbourWound(false, 0.9)).toBe('none');
});
