import {describe, expect, it} from "@jest/globals";
import planRooms, {countFlatRooms, isHome, planFlatRooms} from "./roomPlan";

describe('the rooms of a home', () => {
	it('are a living room, a kitchen and a bathroom downstairs', () => {
		expect(planRooms([20, 5, 11], 0, 0)).toEqual(['客廳', '浴室', '廚房']);
		expect(planRooms([9, 20, 5, 11], 0, 1)).toEqual(['儲藏室', '客廳', '浴室', '廚房']);
	});

	it('are left out in turn where there is no room for them', () => {
		expect(planRooms([20, 17], 0, 0)).toEqual(['客廳', '廚房']);
		expect(planRooms([37], 0, 0)).toEqual(['客廳']);
	});

	it('are two bedrooms and a bathroom upstairs', () => {
		expect(planRooms([15, 6, 14], 1)).toEqual(['臥室', '浴室', '臥室']);
		expect(planRooms([15, 6, 14, 10], 2)).toEqual(['臥室', '浴室', '臥室', '書房']);
		expect(planRooms([25, 25], 1)).toEqual(['臥室', '臥室']);
		expect(planRooms([30, 10], 1)).toEqual(['臥室', '浴室']);
		expect(planRooms([50], 1)).toEqual(['臥室']);
	});

	it('leave the room with the stairs for passing through, where two others can be bedrooms', () => {
		expect(planRooms([5, 7, 24, 14], 1, -1, 2)).toEqual(['浴室', '臥室', '書房', '臥室']);
		expect(planRooms([5, 24, 14], 1, -1, 1)).toEqual(['浴室', '臥室', '臥室']);
	});

	it('are only for houses of two to four floors', () => {
		expect([1, 2, 4, 5].map(storeys => isHome(storeys, 60))).toEqual([false, true, true, false]);
		expect(isHome(3, 400)).toBe(false);
	});
});

describe('the rooms of a flat', () => {
	it('are one to sleep in and a bathroom, then a living room, bedrooms and a kitchen', () => {
		expect(planFlatRooms([15], 0)).toEqual(['臥室']);
		expect(planFlatRooms([15, 5], 0)).toEqual(['臥室', '浴室']);
		expect(planFlatRooms([18, 5, 12], 0)).toEqual(['客廳', '浴室', '臥室']);
		expect(planFlatRooms([18, 5, 12, 9], 0)).toEqual(['客廳', '浴室', '臥室', '廚房']);
		expect(planFlatRooms([18, 14, 12, 9, 5], 0)).toEqual(['客廳', '臥室', '臥室', '廚房', '浴室']);
	});

	it('are as many as there is room for', () => {
		expect([20, 40, 60, 90].map(countFlatRooms)).toEqual([1, 2, 3, 4]);
	});
});
