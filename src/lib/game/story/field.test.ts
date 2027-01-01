import {createField, followField, growField, isFieldReady, isOnField} from "./field";

// a wall from z -20 to 20 at x 10, with a yard shut in on all sides at x 30
const isFree = (x: number, z: number): boolean => !(Math.abs(x - 10) < 0.7 && Math.abs(z) < 20) &&
	!(Math.max(Math.abs(x - 30), Math.abs(z)) < 4 && Math.max(Math.abs(x - 30), Math.abs(z)) > 2.5);

test('a few squares at a time, and then whoever follows it gets there round the wall', () => {
	const field = createField({x: 0, z: 0}, 50, 1);
	let steps = 0;

	while (!growField(field, 70, isFree)) {
		steps++;
	}

	expect(steps).toBeGreaterThan(20);
	expect(isFieldReady(field)).toBe(true);

	for (const [fromX, fromZ] of [[20, 0], [40, 10], [12, -19], [-30, 5], [25, 40]]) {
		let [x, z] = [fromX, fromZ];
		let way = 0;

		while (Math.hypot(x, z) > 1.5 && way < 200) {
			const to = followField(field, x, z);
			const away = Math.hypot(to.x - x, to.z - z);
			x += (to.x - x) / away * 0.2;
			z += (to.z - z) / away * 0.2;
			way += 0.2;
			// the walls are measured with room to spare for a body
			expect(Math.abs(x - 10) < 0.3 && Math.abs(z) < 19.4).toBe(false);
		}

		expect(Math.hypot(x, z)).toBeLessThan(1.6);
		expect(way).toBeLessThan(95);
	}

	// nobody gets out of the yard, and what is farther off is not known
	expect(isOnField(field, 30, 0)).toBe(false);
	expect(followField(field, 30, 0)).toBeNull();
	expect(followField(field, 90, 0)).toBeNull();
	expect(isOnField(field, 20, 0)).toBe(true);
});
