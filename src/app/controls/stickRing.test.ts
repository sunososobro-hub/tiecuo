import {getKnobOffset} from "./stickRing";

describe('getKnobOffset', () => {
	it('follows the thumb within reach', () => {
		expect(getKnobOffset(30, -40, 96)).toEqual([30, -40]);
	});

	it('stops at the reach, in the same direction', () => {
		const [x, y] = getKnobOffset(300, -400, 100);

		expect(x).toBeCloseTo(60);
		expect(y).toBeCloseTo(-80);
	});
});
