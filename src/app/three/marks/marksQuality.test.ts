import getMarksQuality from "./marksQuality";

test('phones with little memory have no marks until a real one was measured, the others small ones; the address comes first', () => {
	expect(getMarksQuality('', false, false)).toBe('high');
	expect(getMarksQuality('', true, false)).toBe('low');
	expect(getMarksQuality('', true, true)).toBe('off');
	expect(getMarksQuality('?marks=low', true, true)).toBe('low');
	expect(getMarksQuality('?marks=off', false, false)).toBe('off');
	expect(getMarksQuality('?marks=nonsense', true, true)).toBe('off');
});
