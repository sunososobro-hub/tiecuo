import {BoomOutdoors, getBoom, getSwitchedPitch, StandPitch} from "~/app/controls/thirdPerson";

const eye = {x: 0, y: 1.6, z: 0};

describe('third person camera', () => {
	it('stands back and above when nothing is in the way', () => {
		const boom = getBoom(eye, 0, 0, () => false, BoomOutdoors, BoomOutdoors, 0.1);

		expect(boom.distance).toBeCloseTo(BoomOutdoors);
		expect(boom.x).toBeCloseTo(-BoomOutdoors);
		expect(boom.y).toBeGreaterThan(0);
	});

	it('comes in front of a wall at once', () => {
		const boom = getBoom(eye, 0, 0, x => x < -1, BoomOutdoors, BoomOutdoors, 0.1);

		expect(boom.x).toBeGreaterThanOrEqual(-1);
	});

	it('goes back out slowly', () => {
		expect(getBoom(eye, 0, 0, () => false, BoomOutdoors, 1, 0.1).distance).toBeCloseTo(1.4);
	});
});

describe('switching between the two views', () => {
	it('looks ahead through the own eyes, not at the feet', () => {
		expect(getSwitchedPitch(StandPitch, false)).toBeCloseTo(0);
	});

	it('comes back to the same look', () => {
		expect(getSwitchedPitch(getSwitchedPitch(0.4, false), true)).toBeCloseTo(0.4);
	});
});
