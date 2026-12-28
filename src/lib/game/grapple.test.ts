import {createDead, Dead, DeadWorld, strikeDead, updateDead} from "./dead";
import {createGrapple, grab, isHeld, passGrapple, pressesNeeded, struggle} from "./grapple";

const me = {x: 0, z: 0};
const near = (): Dead => createDead(0, 0.8, 0, Math.PI);

describe('taken hold of (#543)', () => {
	const world = (): DeadWorld & {lunged: Dead[]; grabbed: Dead[]} => ({
		scale: 1, prey: [{...me, noise: 5, grabbable: true}], light: null, night: false, allows: () => true,
		lunged: [], grabbed: []
	});

	it('is lunged at first, and takes hold only after that', () => {
		const dead = near(), seen = world();

		expect(updateDead([dead], seen, 0.1)).toEqual([]);
		expect(seen.lunged).toEqual([dead]);
		expect(seen.grabbed).toEqual([]);

		updateDead([dead], seen, 0.7);
		expect(seen.grabbed).toEqual([dead]);
	});

	it('misses when one steps back or hits it meanwhile', () => {
		for (const hit of [false, true]) {
			const dead = near(), seen = world(), herd = [dead];
			updateDead(herd, seen, 0.1);

			if (hit) {
				strikeDead(herd, dead, 'hand', 0, 0, 1);
			} else {
				seen.prey[0].z = -1;
			}

			updateDead(herd, seen, 0.7);
			expect(seen.grabbed).toEqual([]);
		}
	});

	it('gets free by pressing, harder with more of them, and is left alone for a moment', () => {
		const grapple = createGrapple();
		const [one, two, three] = [near(), near(), near()];
		grab(grapple, one);
		expect(pressesNeeded(grapple)).toBe(6);
		grab(grapple, two);
		grab(grapple, three);
		expect(pressesNeeded(grapple)).toBe(18);

		for (let i = 0; i < 17; i++) {
			expect(struggle(grapple, me, 1)).toBe(false);
		}

		expect(struggle(grapple, me, 1)).toBe(true);
		expect(isHeld(grapple)).toBe(false);
		expect([one.stagger, one.holding]).toEqual([2, false]);
		expect(grab(grapple, one)).toBe(false);
		passGrapple(grapple, me, 1, 1.1);
		expect(grab(grapple, one)).toBe(true);
	});

	it('the raincoat stops two bites, four more kill, and health comes back when left alone', () => {
		const grapple = createGrapple();
		const bites = [];

		for (let i = 0; i < 6; i++) {
			passGrapple(grapple, me, 1, 2);
			grab(grapple, near());
			bites.push(passGrapple(grapple, me, 1, 3));
		}

		expect(bites).toEqual(['coat', 'torn', 'hurt', 'hurt', 'hurt', 'dead']);

		grapple.body.hp = 0.5;
		passGrapple(grapple, me, 1, 19);
		expect(grapple.body.hp).toBe(0.5);
		passGrapple(grapple, me, 1, 10);
		expect(grapple.body.hp).toBeCloseTo(0.6);
	});
});
