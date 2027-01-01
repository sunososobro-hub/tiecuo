import MathUtils from "~/lib/math/MathUtils";
import {getHighGround, getMonth, getSnowRules, Regions} from "./highGround";

const north = (lat: number): number => MathUtils.degrees2meters(lat, 121).x;

test('Taiwan has snow in winter and none in summer', () => {
	expect(getHighGround(north(23.47))).toBe(Regions.taiwan);
	expect([12, 1, 2, 3].map(month => getSnowRules(Regions.taiwan, month)?.line >= 3000)).toEqual([true, true, true, true]);

	for (const month of [4, 5, 6, 7, 8, 9, 10, 11]) {
		expect(getSnowRules(Regions.taiwan, month)).toBeNull();
	}
});

test('Mount Fuji keeps its snow', () => {
	expect(getHighGround(north(35.36))).toBe(Regions.fuji);

	for (let month = 1; month <= 12; month++) {
		expect(getSnowRules(Regions.fuji, month)).not.toBeNull();
	}
});

test('the month is the date of the map in Taiwan, unless the address or the config says another', () => {
	expect(getMonth(Date.parse('2026-12-31T15:59:00Z'), '', 0)).toBe(12);
	expect(getMonth(Date.parse('2026-12-31T16:00:00Z'), '', 0)).toBe(1);
	expect(getMonth(0, '?debug&month=7', 0)).toBe(7);
	expect(getMonth(0, '?month=13', 2)).toBe(2);
	expect(getMonth(0, '?month=7', 2)).toBe(7);
});
