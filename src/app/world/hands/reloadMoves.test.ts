import getReloadMove, {ReloadParts} from './reloadMoves';

describe('changing a magazine', () => {
	it('starts and ends with the gun held as usual and the magazine in', () => {
		for (const t of [0, 1]) {
			const {tilt, hand, magazine, rack} = getReloadMove(t);

			expect(tilt).toBeCloseTo(0);
			expect(hand[1]).toBeCloseTo(0.005);
			expect(hand[2]).toBeCloseTo(0.261);
			expect(magazine).toEqual([0, 0, 0]);
			expect(rack).toBe(0);
		}
	});

	it('takes the old one out, has none for a moment, puts the new one in and draws the bolt', () => {
		expect(getReloadMove(ReloadParts.out - 0.001).magazine[1]).toBeLessThan(-0.25);
		expect(getReloadMove((ReloadParts.out + ReloadParts.fetch) / 2).magazine).toBeNull();
		expect(getReloadMove(ReloadParts.in).magazine).toEqual([0, 0, 0]);
		expect(getReloadMove((ReloadParts.toBolt + ReloadParts.rack) / 2).rack).toBeGreaterThan(0.5);
	});

	it('never jumps', () => {
		for (let t = 0.005; t <= 1; t += 0.005) {
			const a = getReloadMove(t - 0.005).hand, b = getReloadMove(t).hand;

			expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.05);
		}
	});
});
