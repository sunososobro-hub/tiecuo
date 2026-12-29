import {createHunterEye, Eye, eyeLabel, openEye, seenPrints, smelled, updateEye} from "./hunterEye";

const me = {x: 0, z: 0};

test('whoever walks leaves prints, the newer the brighter', () => {
	const eye = createHunterEye();
	const one = {x: 0, z: 0};

	for (let i = 0; i < 100; i++) {
		updateEye(eye, [one], 1, 0.1);
		one.x += 0.12;
	}

	expect(seenPrints(eye, me, 1)).toHaveLength(0);
	openEye(eye);
	const prints = seenPrints(eye, me, 1);
	expect(prints.length).toBeGreaterThan(8);
	expect(prints[prints.length - 1].fresh).toBeGreaterThan(prints[0].fresh);
	expect(prints[0].side).toBe(-prints[1].side);
});

test('a jump leaves none, and old prints go', () => {
	const eye = createHunterEye();
	const one = {x: 0, z: 0};
	updateEye(eye, [one], 1, 0.1);
	one.x = 20;
	updateEye(eye, [one], 1, 0.1);
	expect(eye.prints).toHaveLength(0);
	one.x = 21;
	updateEye(eye, [one], 1, 0.1);
	expect(eye.prints).toHaveLength(1);
	updateEye(eye, [], 1, Eye.life + 1);
	expect(eye.prints).toHaveLength(0);
});

test('it closes after a while and has to rest', () => {
	const eye = createHunterEye();
	expect(eyeLabel(eye)).toBe('獵人眼');
	expect(openEye(eye)).toBe(true);
	expect(eyeLabel(eye)).toBe(`亮 ${Eye.active}`);
	expect(smelled(eye, [{x: 90, z: 0}, {x: 30, z: 0}, {x: 5, z: 0}], me, 1).map(one => one.x)).toEqual([5, 30]);
	updateEye(eye, [], 1, Eye.active);
	expect(eyeLabel(eye)).toBe(`冷卻 ${Eye.cooldown}`);
	expect(openEye(eye)).toBe(false);
	updateEye(eye, [], 1, Eye.cooldown);
	expect(openEye(eye)).toBe(true);
});
