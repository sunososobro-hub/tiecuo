import {createSideFinder, getMatrix, isAboutShape, isTurnedNow, isTurnNeeded, Side, swapMedia, toPage, toPicture, toPictureMove, Turn} from "./turn";

const turn = (side: Side, shift: number = 0): Turn => ({width: 390, height: 844, side, shift});

describe('the picture in an upright page', () => {
	it('has its corners where the phone laid on that side shows them', () => {
		// on its left side: the top of the page is at the left, its right edge at the top
		expect(toPicture(turn('left'), 390, 0)).toEqual([0, 0]);
		expect(toPicture(turn('left'), 0, 844)).toEqual([844, 390]);
		expect(toPicture(turn('right'), 0, 844)).toEqual([0, 0]);
		expect(toPicture(turn('right'), 390, 0)).toEqual([844, 390]);
	});

	it.each<[Side, number]>([['left', 0], ['right', 0], ['left', 120], ['right', 120]])('goes there and back: %s, %d', (side, shift) => {
		const at = turn(side, shift);
		expect(toPicture(at, ...toPage(at, 700, 55))).toEqual([700, 55]);

		// the style says the same as the numbers
		const [a, b, c, d, e, f] = getMatrix(at).match(/-?\d+/g).map(Number);
		expect([a * 700 + c * 55 + e, b * 700 + d * 55 + f]).toEqual(toPage(at, 700, 55));

		// and so does a way moved
		const [x0, y0] = toPicture(at, 100, 200);
		const [x1, y1] = toPicture(at, 107, 190);
		expect(toPictureMove(at, 7, -10)).toEqual([x1 - x0, y1 - y0]);
	});

	it('is turned for an upright page only, and not by the keyboard', () => {
		expect(isTurnNeeded({width: 390, height: 844}, null, false)).toBe(true);
		expect(isTurnNeeded({width: 844, height: 390}, {width: 390, isTurned: true}, false)).toBe(false);
		expect(isTurnNeeded({width: 360, height: 300}, {width: 360, isTurned: true}, true)).toBe(true);
		// really turned while typing
		expect(isTurnNeeded({width: 640, height: 200}, {width: 360, isTurned: true}, true)).toBe(false);
	});
});

it('turns the conditions of styles', () => {
	expect(swapMedia('(max-height: 480px) and (orientation: landscape)')).toBe('(max-width: 480px) and (orientation: portrait)');
	expect(swapMedia('(pointer: fine) and (min-width: 700px)')).toBe('(pointer: fine) and (min-height: 700px)');
	expect(isAboutShape('(pointer: coarse)')).toBe(false);
	expect(isAboutShape('(orientation: portrait)')).toBe(true);
});

it('finds the side the phone lies on, once it is sure', () => {
	const find = createSideFinder();
	const hold = (x: number, y: number, times: number): Side => {
		let side: Side = null;

		for (let i = 0; i < times; i++) {
			side = find(x, y);
		}

		return side;
	};

	expect(hold(0, 9.8, 50)).toBe(null);
	expect(hold(9.5, 1, 3)).toBe(null);
	expect(hold(9.5, 1, 20)).toBe('left');
	expect(hold(-9.5, 1, 20)).toBe('right');
	// lying on a table
	expect(hold(0.3, 0.2, 50)).toBe(null);
});

it('leaves a page that is to be seen upright as the phone holds it (#973)', () => {
	expect(isTurnedNow(true, false)).toBe(true);
	expect(isTurnedNow(true, true)).toBe(false);
	expect(isTurnedNow(false, false)).toBe(false);
});
