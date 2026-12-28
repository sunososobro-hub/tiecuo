import MathUtils from "~/lib/math/MathUtils";
import {FujiSummit} from "~/lib/tile-processing/vector/providers/fuji";
import {fujiAlpineShare} from "./fujiGroundRules";
import {groundKindAt} from "./groundSample";

const summit = MathUtils.degrees2meters(FujiSummit.lat, FujiSummit.lon);
const stretch = MathUtils.getMercatorScaleFactor(FujiSummit.lat);
const share = (height: number, slope = 0.36, distance = 4000, usage = 0): number =>
	fujiAlpineShare(summit.x + 1900, summit.y - 800, height * stretch, slope, distance, usage);

test('altitude removes the far canopy but keeps the lower forest', () => {
	expect(share(850)).toBe(0);
	expect(share(2100)).toBeGreaterThan(0);
	expect(share(2100)).toBeLessThan(1);
	expect(share(3000)).toBe(1);
	expect(share(2100, 0.7)).toBeGreaterThan(share(2100, 0.1));
	expect(groundKindAt(5, 5, 0, 0.1, 10, share(3000))).toBe('natural');
});

test('close trees, built-up land and Taiwan remain unchanged', () => {
	expect(share(3000, 0.36, 250)).toBe(0);
	expect(share(3000, 0.36, 600)).toBeGreaterThan(0);
	expect(share(3000, 0.36, 4000, 0.12)).toBe(0);
	const taiwan = MathUtils.degrees2meters(24, 121);
	expect(fujiAlpineShare(taiwan.x, taiwan.y, 3500 * stretch, 0.5, 6000, 0)).toBe(0);
});
