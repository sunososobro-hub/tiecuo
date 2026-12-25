import HandPose from "./handPose";
import getHandProjection from "./handProjection";
import getHandModel from "./handModel";
import Mat4 from "~/lib/math/Mat4";
import {GLBGeometry} from "~/app/objects/models/parseGLB";

const project = ({values: m}: Mat4, [x, y, z]: number[]): number[] => {
	const [cx, cy, cz, cw] = [0, 1, 2, 3].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
	return [cx / cw, cy / cw, cz / cw];
};
const run = (pose: HandPose, speed: number, pitch: number, aspect = 1.6): number[][] => {
	let arms = pose.update(0.016, speed, pitch, aspect);
	for (let i = 0; i < 100; i++) {
		arms = pose.update(0.016, speed, pitch, aspect);
	}
	return arms.map(({matrix}) => Array.from(matrix.values).slice(12, 15));
};

test('standing still, both hands hang alike on their own side, in the lower part of the view', () => {
	for (const aspect of [16 / 9, 9 / 19]) {
		const [right, left] = run(new HandPose(), 0, 0, aspect);
		const [x, y] = project(getHandProjection(aspect, Mat4.identity()), right);

		expect(right[0]).toBeCloseTo(-left[0]);
		expect(right[1]).toBeCloseTo(left[1]);
		expect(x).toBeGreaterThan(0);
		expect(x).toBeLessThan(0.9);
		expect(y).toBeLessThan(0);
		expect(y).toBeGreaterThan(-1.3);
	}
});

test('walking swings them against each other, looking down brings them up', () => {
	const still = run(new HandPose(), 0, 0)[0];
	const [right, left] = run(new HandPose(), 1.5, 0);

	expect(Math.sign(right[2] - still[2])).toBe(-Math.sign(left[2] - still[2]));
	expect(run(new HandPose(), 0, 1)[0][1]).toBeGreaterThan(still[1]);
});

test('the hands are in front of a wall the body touches, and nearer parts still cover farther ones', () => {
	const street = Mat4.perspective(1, 1.6, 0.25, 100000);
	const hands = getHandProjection(1.6, street);
	const depth = (z: number): number => project(hands, [0, 0, z])[2];

	expect(depth(-0.021)).toBeGreaterThanOrEqual(-1);
	expect(depth(-0.3)).toBeLessThan(depth(-0.6));
	expect(depth(-0.9)).toBeLessThan(project(street, [0, 0, -0.27])[2]);
});

test('the left hand is the mirrored right one and still faces out', () => {
	const hand = {
		position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
		color: new Float32Array(9).fill(1), uv: new Float32Array(6), indices: new Uint32Array([0, 1, 2]), parts: [], tint: null
	} as GLBGeometry;
	const facing = (side: number): number => {
		const {position: p, indices} = getHandModel(hand, 0, 3, side);
		const [a, b, c] = Array.from(indices).map(i => [p[i * 3], p[i * 3 + 1]]);
		return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
	};

	expect(getHandModel(hand, 0, 3, -1).position[3]).toBe(-1);
	expect(facing(1)).toBe(1);
	expect(facing(-1)).toBe(1);
	expect(Array.from(hand.indices)).toEqual([0, 1, 2]);
});
