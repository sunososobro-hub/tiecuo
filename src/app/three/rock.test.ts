// both names are one file: the same for both, and not virtual, or it depends on which test ran before in the same process (#1459)
jest.mock('three/webgpu', () => ({...jest.requireActual<object>('three'), uniform: (value: unknown): unknown => ({value, setGroup(): unknown { return this; }})}));
jest.mock('three/tsl', () => ({...jest.requireActual<object>('three'), uniform: (value: unknown): unknown => ({value, setGroup(): unknown { return this; }})}));

import MathUtils from "~/lib/math/MathUtils";
import {Regions} from "~/lib/game/highGround";
import {getRockShare} from "./rock";
import {groundKindAt, noise} from "./groundSample";

const at = ([lat, lon]: [number, number], north: number, east: number): {x: number; z: number; stretch: number} => {
	const {x, y} = MathUtils.degrees2meters(lat, lon);

	return {x: x + north, z: y + east, stretch: MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x + north, 0).lat)};
};
const share = (region: 'taiwan' | 'fuji', height: number, slope = 0.36, usage = 0): number => {
	const {x, z, stretch} = at(Regions[region].summit, 1900, -800);

	return getRockShare(x, z, height * stretch, slope, usage);
};

test('altitude removes the wood but keeps the lower forest', () => {
	expect(share('fuji', 850)).toBe(0);
	expect(share('fuji', 2100)).toBeGreaterThan(0);
	expect(share('fuji', 2100)).toBeLessThan(1);
	expect(share('fuji', 3000)).toBe(1);
	expect(share('fuji', 2100, 0.7)).toBeGreaterThan(share('fuji', 2100, 0.1));
	expect(groundKindAt(5, 5, 0, 0.1, 10, share('fuji', 3000))).toBe('natural');
	expect(share('fuji', 3000, 0.36, 0.12)).toBe(0);
});

test('in Taiwan the woods go up to 3,500 m, and nothing changes half way up', () => {
	for (let height = 0; height <= 3100; height += 100) {
		expect(share('taiwan', height, 1)).toBe(0);
	}

	expect(share('taiwan', 3400, 0.1)).toBeLessThan(0.2);
	expect(share('taiwan', 3850, 0.5)).toBeGreaterThan(0.9);
});

test('on Mount Fuji the mask is the one it had (#722)', () => {
	const smooth = (a: number, b: number, n: number): number => {
		const t = Math.max(0, Math.min(1, (n - a) / (b - a)));

		return t * t * (3 - 2 * t);
	};

	for (const dx of [-15000, -2500, 0, 1900, 15000]) {
		for (const dz of [-14000, -800, 1600, 14000]) {
			for (const height of [700, 1500, 2100, 2700, 3500]) {
				for (const slope of [0.1, 0.36, 0.75]) {
					const {x, z, stretch} = at(Regions.fuji.summit, dx, dz);
					const patch = noise(dx / 220 + 17, dz / 420 + 17);
					const original = height <= 1550 - 1.5 * 480 ? 0 : smooth(1550, 2600, height + (patch - 0.5) * 480 + smooth(0.24, 0.68, slope) * 480);

					expect(getRockShare(x, z, height * stretch, slope)).toBeCloseTo(original, 4);
				}
			}
		}
	}
});
