import {describe, expect, it} from "@jest/globals";
import {getShopFloor} from "./shopFloor";

describe('a shop on a slope', () => {
	it('stands as before on flat ground and where the street is the low side', () => {
		expect(getShopFloor([5, 5, 5], [5], 0.9)).toBe(5);
		// back 8 m, street 5 m
		expect(getShopFloor([8, 6.5, 5], [5], 0.9)).toBeCloseTo(5.9);
	});

	it('is never under the ground at the street where the street is the high side', () => {
		// street 8 m, back 5 m: before, 5.9 m, and the front 2 m in the ground
		expect(getShopFloor([5, 6.5, 8], [8, 7.6], 0.9)).toBe(8);
	});

	it('without the street side, as before', () => {
		expect(getShopFloor([5, 6.5, 8], [], 0.9)).toBeCloseTo(5.9);
	});
});
