import {alignSights, getAimClimb, getAimKick, getAimSpread, getAimSway, getAimTurn, getAimWalk, getAimZoom, getBreathSway, stepAim} from "./aim";

const run = (from: number, isWanted: boolean, seconds: number, fps: number): number => {
	let share = from;

	for (let i = 0; i < Math.round(seconds * fps); i++) {
		share = stepAim(share, isWanted, 1 / fps);
	}

	return share;
};

describe('looking along the sights (#567)', () => {
	it.each([20, 60, 144])('takes about a quarter of a second at %i frames a second, both ways, and arrives', fps => {
		expect(run(0, true, 0.05, fps)).toBeLessThan(0.6);
		expect(run(0, true, 0.25, fps)).toBeGreaterThan(0.88);
		expect(run(0, true, 1, fps)).toBe(1);
		expect(run(1, false, 1, fps)).toBe(0);
	});

	it('changes nothing at the hip', () => {
		for (const get of [getAimTurn, getAimWalk, getAimSway, getAimClimb, getAimKick]) {
			expect(get(0)).toBe(1);
			expect(get(1)).toBeLessThan(0.6);
		}

		expect(getAimZoom(0, 1.8)).toBe(1);
		expect(getBreathSway(1, 0)).toEqual({yaw: 0, pitch: 0});
	});

	it('narrows the view as in the other game: 68 to 36 degrees, on an upright phone 80 to 46', () => {
		expect(68 / getAimZoom(1, 1.8)).toBeCloseTo(36, 0);
		expect(80 / getAimZoom(1, 0.5)).toBeCloseTo(46, 0);
	});

	it('is far more exact, steadier when still or crouched, and a long burst still scatters', () => {
		expect(getAimSpread(1, 0)).toBeLessThan(getAimSpread(0, 0) / 20);
		expect(getAimSpread(1, 1)).toBeGreaterThan(getAimSpread(1, 0) * 5);
		expect(getAimSpread(1, 1)).toBeLessThan(getAimSpread(0, 1) / 3);
		expect(getAimSpread(0, 0, {isMoving: true})).toBeGreaterThan(getAimSpread(0, 0));
		expect(getAimSpread(0, 0, {isCrouching: true})).toBeLessThan(getAimSpread(0, 0));
	});

	it('breathes, less when crouched and more when hurt', () => {
		const size = (stance = {}): number => Math.abs(getBreathSway(1, 1, stance).yaw);
		expect(size({isCrouching: true})).toBeCloseTo(size() / 2);
		expect(size({isHurt: true})).toBeCloseTo(size() * 2);
		expect(size()).toBeLessThan(0.002);
	});

	it('puts both sights in the middle of the picture, whatever their heights', () => {
		for (const sights of [{rear: [0.1285, 0.03], front: [0.1405, 0.41]}, {rear: [0.09, -0.05], front: [0.08, 0.15]}] as const) {
			const {y, z, tip} = alignSights({rear: [...sights.rear], front: [...sights.front]}, 0.3);
			// as heldWeapon.ts places it: turned to point away, tipped, moved
			const seen = ([height, along]: readonly [number, number]): number[] => [
				y + height * Math.cos(tip) + along * Math.sin(tip), z + height * Math.sin(tip) - along * Math.cos(tip)
			];

			expect(seen(sights.rear)[0]).toBeCloseTo(0);
			expect(seen(sights.rear)[1]).toBeCloseTo(-0.3);
			expect(seen(sights.front)[0]).toBeCloseTo(0);
			expect(seen(sights.front)[1]).toBeLessThan(-0.3);
		}
	});
});
