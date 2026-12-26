import {createFighter, getHeld, nextHeld, swing, Target} from "./fight";
import Noises, {NoiseSeconds} from "./noise";

const me = {x: 100, z: 100, yaw: 0};
// two map units to a metre
const scale = 2;

describe('a blow on the map', () => {
	test('reaches what is in front, by the walking camera, and nothing behind or far', () => {
		for (const yaw of [0, Math.PI / 2, 2.5, -2]) {
			const at = (metres: number, turn: number): Target => ({
				x: me.x + Math.cos(yaw + turn) * metres * scale, z: me.z + Math.sin(yaw + turn) * metres * scale
			});
			const [front, behind, far] = [at(1, 0), at(1, Math.PI), at(3, 0)];
			const blow = swing(createFighter(), 'knife', {...me, yaw}, [behind, far, front], new Noises(), scale);

			expect(blow.hit).toBe(front);
			expect(front.hurts).toBeGreaterThan(0);
			expect(behind.hurts).toBeUndefined();
		}
	});

	test('costs breath, has to wait, and breath comes back', () => {
		const fighter = createFighter();
		const noises = new Noises();

		expect(swing(fighter, null, me, [], noises, scale)).not.toBeNull();
		expect(swing(fighter, null, me, [], noises, scale)).toBeNull();

		let thrown = 1;

		for (let i = 0; i < 20; i++) {
			fighter.update(0.6);
			thrown += swing(fighter, 'bat', me, [], noises, scale) ? 1 : 0;

			if (fighter.stamina < 28) {
				break;
			}
		}

		expect(thrown).toBeLessThan(21);
		fighter.update(1);
		fighter.update(5);
		expect(fighter.stamina).toBe(100);
	});

	test('the fight is heard within its reach, then dies away', () => {
		const noises = new Noises();
		swing(createFighter(), 'bat', me, [], noises, scale);

		expect(noises.heard(me.x + 17 * scale, me.z, scale)).toMatchObject({x: me.x, z: me.z});
		expect(noises.heard(me.x + 19 * scale, me.z, scale)).toBeNull();
		noises.update(NoiseSeconds);
		expect(noises.heard(me.x, me.z, scale)).toBeNull();
	});

	test('the hands hold the best carried one until another is asked for', () => {
		const arms = {knife: 1, tool: 1};

		expect(getHeld(arms)).toBe('knife');
		expect(nextHeld(arms, 'knife')).toBe('tool');
		expect(nextHeld(arms, 'tool')).toBeNull();
		expect(getHeld(arms, null)).toBeNull();
		expect(getHeld({tool: 1}, 'knife')).toBe('tool');
	});
});
