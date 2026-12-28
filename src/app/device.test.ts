import '../../partmoor/smooth/pictures.js';
import {classifyDevice, Limits} from "./device";

test('what a phone does not tell counts as little', () => {
	const good = {isPhone: true, memory: 8, cores: 8, largestPicture: 16384};

	expect(classifyDevice(good)).toBe('medium');
	// an iPhone: no word about its memory
	expect(classifyDevice({...good, memory: undefined})).toBe('weak');
	expect(classifyDevice({...good, memory: 4})).toBe('weak');
	expect(classifyDevice({...good, cores: undefined})).toBe('weak');
	expect(classifyDevice({...good, largestPicture: 4096})).toBe('weak');
	expect(classifyDevice({isPhone: true})).toBe('weak');
});

test('a computer is never cut down, whatever it tells', () => {
	expect(classifyDevice({isPhone: false})).toBe('computer');
	expect(classifyDevice({isPhone: false, memory: 2, cores: 2})).toBe('computer');
	expect(Limits.computer).toEqual({mapMeters: 8000, mapTiles: 150, firstQuality: 0, modelPicture: Infinity, leafPicture: Infinity});
});

test('a picture keeps its shape, and one that fits is left as it is', () => {
	expect(Partmoor.fitPicture(1024, 2576, 512)).toEqual({width: 512, height: 1288});
	expect(Partmoor.fitPicture(512, 512, 512)).toEqual({width: 512, height: 512});
	expect(Partmoor.fitPicture(1024, 2576, Infinity)).toEqual({width: 1024, height: 2576});
});
