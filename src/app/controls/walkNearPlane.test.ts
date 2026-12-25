import getWalkNearPlane from "./walkNearPlane";

const cornerDistance = (fov: number, aspect: number): number => {
	const tan = Math.tan(fov * Math.PI / 360);

	return getWalkNearPlane(fov, aspect, 0.4) * Math.hypot(1, tan, tan * aspect);
};

test('the corners of the view never reach past a wall', () => {
	for (const fov of [5, 40, 75, 90, 120]) {
		for (const aspect of [0.45, 1, 16 / 9, 2.4, 3.6]) {
			expect(cornerDistance(fov, aspect)).toBeLessThan(0.4);
		}
	}
});

test('the usual view keeps the usual near plane', () => {
	expect(getWalkNearPlane(40, 16 / 9, 0.4)).toBe(0.3);
	expect(getWalkNearPlane(75, 0.46, 0.4)).toBe(0.3);
});
