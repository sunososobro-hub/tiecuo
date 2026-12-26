import {createFighter, getHeld, nextHeld, swing, Target} from "./fight";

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
			const blow = swing(createFighter(), 'knife', {...me, yaw}, [behind, far, front], scale);

			expect(blow.hit).toBe(front);
		}
	});

	test('costs breath, has to wait, and breath comes back', () => {
		const fighter = createFighter();
		expect(swing(fighter, null, me, [], scale)).not.toBeNull();
		expect(swing(fighter, null, me, [], scale)).toBeNull();

		let thrown = 1;

		for (let i = 0; i < 20; i++) {
			fighter.update(0.6);
			thrown += swing(fighter, 'bat', me, [], scale) ? 1 : 0;

			if (fighter.stamina < 28) {
				break;
			}
		}

		expect(thrown).toBeLessThan(21);
		fighter.update(1);
		fighter.update(5);
		expect(fighter.stamina).toBe(100);
	});

	test('every swing is heard, a bat farther than a knife', () => {
		expect(swing(createFighter(), 'bat', me, [], scale).noise).toBeGreaterThan(swing(createFighter(), 'knife', me, [], scale).noise);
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
