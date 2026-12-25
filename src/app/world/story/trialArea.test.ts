import {inTrialArea, isCareful} from "./trialArea";
import Config from "../../Config";

test('the game starts inside the trial area', () => {
	expect(inTrialArea(Config.StartPosition)).toBe(true);
	expect(inTrialArea({lat: 24.92, lon: 121.1457})).toBe(false);
	expect([0, 1, 2, 3].filter(isCareful)).toEqual([1, 3]);
});
