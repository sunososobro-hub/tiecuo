import MathUtils from "~/lib/math/MathUtils";
import {FujiSummit} from "~/lib/tile-processing/vector/providers/fuji";
import {fujiAlpineShare} from "./fujiGroundRules";
import {groundKindAt, noise} from "./groundSample";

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

test('shared CPU blend exactly preserves the previous Fuji mask', () => {
	const sw = MathUtils.degrees2meters(35.3, 138.6);
	const ne = MathUtils.degrees2meters(35.58, 138.92);
	const smooth = (a: number, b: number, n: number): number => {
		const t = Math.max(0, Math.min(1, (n - a) / (b - a)));

		return t * t * (3 - 2 * t);
	};
	const original = (x: number, z: number, h: number, slope: number, away: number, usage: number): number => {
		if (x <= sw.x || x >= ne.x || z <= sw.y || z >= ne.y ||
			h <= 1550 * stretch - 1.5 * 480 * stretch || away <= 340 || usage >= 0.12) {
			return 0;
		}

		const p = noise((x - summit.x) / 220 + 17, (z - summit.y) / 420 + 17);
		const ragged = h + (p - 0.5) * (480 * stretch) + smooth(0.24, 0.68, slope) * (480 * stretch);

		return smooth(1550 * stretch, 2600 * stretch, ragged) * smooth(340, 800, away) * (1 - smooth(0.01, 0.12, usage));
	};

	for (const dx of [-25000, -2500, 0, 1900, 25000]) {
		for (const dz of [-24000, -800, 1600, 24000]) {
			for (const altitude of [700, 1500, 2100, 2700, 3500]) {
				for (const slope of [0.1, 0.36, 0.75]) {
					for (const away of [250, 600, 4000]) {
						for (const usage of [0, 0.06, 0.12]) {
							const x = summit.x + dx, z = summit.y + dz, h = altitude * stretch;

							expect(fujiAlpineShare(x, z, h, slope, away, usage)).toBe(original(x, z, h, slope, away, usage));
						}
					}
				}
			}
		}
	}
});
