import WalkCollision from "~/app/controls/WalkCollision";

it('stops whoever walks into something that stands by itself (#462)', () => {
	const collision = new WalkCollision(() => [], 600);

	// a wall along x = 300 of a made-up tile whose corner is at (1000, 2000)
	collision.solids.push({
		position: {x: 1000, z: 2000},
		extrudedMesh: {positions: new Float32Array([300, 0, 290, 300, 0, 310, 300, 10, 310, 300, 0, 290, 300, 10, 310, 300, 10, 290])},
		instanceBuffers: new Map()
	} as any);

	expect(collision.push(1299.9, 2300, 0, 0.4).x).toBeCloseTo(1299.6);
});
