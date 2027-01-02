import {BoomOutdoors, easeViewBlend, getBoom, getSwitchedPitch, StandPitch, stepViewBlend, ViewSwitchSeconds, limitPitch, MaxBoomPitch, getIndoorSide} from "~/app/controls/thirdPerson";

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

	it('stays right behind where only the shoulder side is walled', () => {
		const boom = getBoom(eye, 0, 0, (x, _y, z) => z > 0.3 && x < -0.5, BoomOutdoors, BoomOutdoors, 0.1);

		expect(boom.distance).toBeCloseTo(BoomOutdoors);
		expect(Math.abs(boom.z)).toBeLessThan(0.01);
	});

	it('goes lower behind somebody on the way up', () => {
		const level = getBoom(eye, 0, 0, () => false, BoomOutdoors, BoomOutdoors, 0.1);
		const climbing = getBoom(eye, 0, 0, () => false, BoomOutdoors, BoomOutdoors, 0.1, 1);

		expect(climbing.y).toBeLessThan(level.y - 1);
	});
});

// Facing +x the right hand is +z (#1189)
describe('third person camera in a room', () => {
	const boom = (isBlocked: (x: number, y: number, z: number) => boolean, previousSide: number | null = null): ReturnType<typeof getBoom> => (
		getBoom(eye, 0, 0, isBlocked, 2.6, 2.6, 1 / 30, 0, isBlocked, previousSide)
	);

	it('looks over the right shoulder with room around, and from the middle in a narrow passage', () => {
		expect(boom(() => false).z).toBeCloseTo(0.35);
		expect(boom((_x, _y, z) => Math.abs(z) > 0.35).z).toBeCloseTo(0);
		expect(getIndoorSide(0.3, 0.3)).toBeCloseTo(0);
	});

	it('goes over to the other shoulder along a wall on the right', () => {
		expect(boom((_x, _y, z) => z > 0.05).z).toBeCloseTo(-0.35);
	});

	it('glides to the other side, but is never in what is beside the person', () => {
		expect(boom((_x, _y, z) => z > 0.45, 0.35).z).toBeCloseTo(0.3);
		expect(boom((_x, _y, z) => z > 0.15, 0.35).z).toBeLessThan(0.15);
	});

	it('finds the side with room behind', () => {
		// a wardrobe behind the right shoulder and the middle
		const isWardrobe = (x: number, _y: number, z: number): boolean => x < -1.1 && z > -0.1;

		expect(boom(isWardrobe).distance).toBeCloseTo(2.6);
		expect(boom(isWardrobe).z).toBeCloseTo(-0.35);
	});
});

describe('switching between the two views', () => {
	it('looks ahead through the own eyes, not at the feet', () => {
		expect(getSwitchedPitch(StandPitch, false)).toBeCloseTo(0);
	});

	it('comes back to the same look', () => {
		expect(getSwitchedPitch(getSwitchedPitch(0.4, false), true)).toBeCloseTo(0.4);
	});

	// Being the zombie starts the shoulder view nearly level, at 0.06 (#1319)
	it('does not tilt a nearly level shoulder look up at the sky', () => {
		expect(getSwitchedPitch(0.06, false)).toBe(0);
		expect(getSwitchedPitch(0, false)).toBe(0);
	});

	it('leaves a look already aimed up where it is', () => {
		expect(getSwitchedPitch(-0.1, false)).toBe(-0.1);
	});
});

describe('gliding between the two views', () => {
	it('takes a while, not one frame', () => {
		const afterFrame = stepViewBlend(1, false, 1 / 60);

		expect(afterFrame).toBeLessThan(1);
		expect(afterFrame).toBeGreaterThan(0.9);
		expect(stepViewBlend(1, false, 0.25)).toBeGreaterThan(0);
		expect(stepViewBlend(1, false, ViewSwitchSeconds)).toBe(0);
		expect(stepViewBlend(0, true, ViewSwitchSeconds)).toBe(1);
	});

	it('eases at both ends and stays in range', () => {
		expect(easeViewBlend(0)).toBe(0);
		expect(easeViewBlend(1)).toBe(1);
		expect(easeViewBlend(0.5)).toBeCloseTo(0.5);
		expect(stepViewBlend(0.1, false, 1)).toBe(0);
	});
});

describe('the shoulder offset at the end of the glide', () => {
	it('fades out instead of snapping sideways', () => {
		const near = getBoom(eye, 0, 0, () => false, 0.05, 0.05, 0.1);
		const nearer = getBoom(eye, 0, 0, () => false, 0.01, 0.01, 0.1);

		expect(Math.abs(near.z)).toBeLessThan(0.05);
		expect(Math.abs(nearer.z)).toBeLessThan(Math.abs(near.z));
	});
});

test('a thin leaf between the eyes and the camera draws it in (#772)', () => {
	// a leaf beside the person, short of the shoulder: the camera's own line passes it by
	const leaf = (x: number, _y: number, z: number): boolean => x < -0.5 && x > -0.7 && z < 2;
	const open = getBoom({x: 0, y: 1.6, z: 0}, 0, 0, () => false, BoomOutdoors, BoomOutdoors, 0.1);
	const cut = getBoom({x: 0, y: 1.6, z: 0}, 0, 0, () => false, BoomOutdoors, BoomOutdoors, 0.1, 0, leaf);

	expect(open.distance).toBeCloseTo(BoomOutdoors);
	expect(cut.x).toBeGreaterThanOrEqual(-0.6);
});

describe('never stuck looking straight down (#827)', () => {
	const own = 86 * Math.PI / 180;
	const places: [string, (x: number, y: number, z: number) => boolean][] = [
		['on a wall one climbs', (x): boolean => x > 0.4],
		['backed against a wall', (x): boolean => x < -0.4],
		['on a roof', (_x, y): boolean => y < 0.3],
		['in a room', (x, y, z): boolean => y > 2.4 || Math.abs(x) > 1.5 || Math.abs(z) > 1.5]
	];

	it.each(places)('looks ahead %s, however far the finger slid', (_name, isBlocked) => {
		const pitch = limitPitch(own, 1, own);
		const boom = getBoom(eye, 0, pitch, isBlocked, BoomOutdoors, BoomOutdoors, 0.1);

		expect(pitch).toBeCloseTo(MaxBoomPitch);
		// the camera is never straight above the person
		expect(Math.atan2(boom.y, Math.hypot(boom.x, boom.z))).toBeLessThan(65 * Math.PI / 180);
	});

	it('still looks up, and down at the feet through the own eyes', () => {
		expect(limitPitch(-1, 1, own)).toBe(-1);
		expect(limitPitch(own, 0, own)).toBe(own);
	});
});

describe('a slit between two houses (#910)', () => {
	// looking along x, walls half a meter to each side, less the camera's room
	const slit = (x: number, _y: number, z: number): boolean => Math.abs(z) > 0.3;

	it('keeps the camera right behind, not over a shoulder', () => {
		const boom = getBoom(eye, 0, 0, slit, BoomOutdoors, BoomOutdoors, 0.1);

		expect(boom.distance).toBeCloseTo(BoomOutdoors);
		expect(boom.z).toBeCloseTo(0);
	});

	it('lets no corner between the person and the camera', () => {
		// a piece of wall across the line, and free room behind it
		const boom = getBoom(eye, 0, 0, (x, _y, z) => Math.abs(z) > 0.3 || x < -1 && x > -1.3, BoomOutdoors, BoomOutdoors, 0.1);

		expect(boom.x).toBeGreaterThanOrEqual(-1);
	});

	it('leaves a lane as it was', () => {
		const boom = getBoom(eye, 0, 0, (_x, _y, z) => Math.abs(z) > 1, BoomOutdoors, BoomOutdoors, 0.1);

		expect(boom.distance).toBeCloseTo(BoomOutdoors);
	});
});
