import {countdownText, inTrialArea, isCareful, isTilePointInTrialArea} from "./trialArea";
import Config from "../../Config";

test('the game starts inside the trial area', () => {
	expect(inTrialArea(Config.StartPosition)).toBe(true);
	expect(inTrialArea({lat: 24.92, lon: 121.1457})).toBe(false);
	expect([0, 1, 2, 3].filter(isCareful)).toEqual([1, 3]);
});

test('a point of a tile has x to the north and z to the east', () => {
	// The tile of the start position, about 555 m wide: the area is 0.63 to 1 of the way east, 0.2 to 0.74 north
	const at = (x: number, z: number): boolean => isTilePointInTrialArea(54821, 28082, x, z, 554.6);

	expect([at(250, 450), at(450, 250), at(250, 300), at(50, 450)]).toEqual([true, false, false, false]);
});

test('the countdown runs until dark and then goes away', () => {
	expect(countdownText(240)).toBe('天黑前囤貨　還有 4:00');
	expect(countdownText(60.2)).toBe('天黑前囤貨　還有 1:01');
	expect(countdownText(0.4)).toBe('天黑前囤貨　還有 0:01');
	expect(countdownText(0)).toBeNull();
	expect(countdownText(-5)).toBeNull();
});
