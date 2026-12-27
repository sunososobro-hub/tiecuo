import {knock, stepKnocked} from './knocked';

test.each([4, 10, 17])('a cone hit at %s m/s flies ahead and comes to lie on its side, on the ground', speed => {
	const cone = knock({x: 100, y: 10.35, z: 50, heading: 1, tall: 0.35, wide: 0.17, scale: 1.1}, 0, speed, 0.5);
	let highest = 0;

	for (let i = 0; i < 600; i++) {
		stepKnocked(cone, 1 / 60, () => 10);
		highest = Math.max(highest, cone.y);
		expect(cone.y).toBeGreaterThan(10);
	}

	expect(highest).toBeGreaterThan(10.8);
	expect(cone.z).toBeGreaterThan(51);
	expect(cone.isDown).toBe(true);
	expect(Math.abs(Math.sin(cone.tumble))).toBeCloseTo(1, 2);
	expect(cone.y).toBeCloseTo(10 + 0.17 * 1.1, 1);
});
