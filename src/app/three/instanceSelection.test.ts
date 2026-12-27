import sortViews, {InstanceShape, Viewer} from "./sortViews";
import thinOut from "./thinOut";

const viewer: Viewer = {
	eye: {x: 12, y: 8, z: -32},
	planes: [[0.8, 0, -0.6, 0], [-0.8, 0, -0.6, 0], [0, 0.8, -0.6, 0], [0, -0.8, -0.6, 0]],
	smallest: 0.0007, step: 3, turn: 0.03, texels: [0.4, 1.1, 4],
	getMaps: (x, y, z, r) => [100, 300, 900].reduce((mask, half, k) =>
		mask | (Math.abs(0.8 * x + 0.6 * z) < half + r && Math.abs(0.3 * x - 0.4 * y - 0.7 * z) < half + r ? 2 << k : 0), 0)
};

const fixture = (stride: number): Float32Array => {
	let seed = 285;
	const random = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
	const numbers = new Float32Array(1000 * stride);

	for (let i = 0; i < numbers.length; i += stride) {
		numbers[i] = (random() - 0.5) * 1800;
		numbers[i + 1] = random() * 90;
		numbers[i + 2] = (random() - 0.5) * 1800;
		numbers[i + 3] = random() * 2;

		for (let k = 4; k < stride; k++) numbers[i + k] = random() * 2 - 1;
	}

	return numbers;
};

test.each([5, 9])('WebGPU selection agrees with an independent distance/frustum/shadow reference (stride %i)', stride => {
	const all = fixture(stride);
	const shape: InstanceShape = {stride, radius: 0.9, reach: 1.2, isStretched: stride === 9};
	const {eye, planes, smallest, step, turn, texels, getMaps} = viewer;
	const mainBands: number[][] = [[], [], [], [], []];
	const shadows = texels.map(() => [] as number[]);

	for (let i = 0; i < all.length; i += stride) {
		const row = Array.from(all.subarray(i, i + stride));
		const [x, y, z] = row;
		const scale = shape.isStretched ? Math.max(...row.slice(3, 6).map(Math.abs)) : row[3];
		const distance = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
		const size = shape.radius * scale;

		if (size < distance * smallest) continue;

		const extent = shape.reach * scale + step;

		if (planes.every(([a, b, c, d]) => a*x + b*y + c*z + d > -(extent + distance * turn))) {
			const band = [15, 40, 100, 300].filter(limit => distance > limit).length;
			mainBands[band].push(...row);
		}

		const maps = getMaps(x, y, z, extent);

		texels.forEach((texel, map) => {
			if (maps & 2 << map && size > texel * 0.75) shadows[map].push(...row);
		});
	}

	const groups = [mainBands.flat(), ...shadows];
	const counts = groups.map(rows => rows.length / stride);
	const starts = counts.map((_, view) => counts.slice(0, view).reduce((sum, count) => sum + count, 0));

	expect(sortViews(all, shape, viewer)).toEqual({instances: new Float32Array(groups.flat()), counts, starts});
});

test('shadow-map projection is skipped only for instances no map can draw', () => {
	const getMaps = jest.fn(() => 6);
	const all = new Float32Array([0, 0, -30, 0.25, 1, 0, 0, -30, 1, 2, 0, 0, -30, 3, 3]);
	const result = sortViews(all, {stride: 5, radius: 1, reach: 1, isStretched: false}, {
		...viewer, smallest: 0, planes: [], texels: [1, 4], getMaps
	});

	expect(getMaps).toHaveBeenCalledTimes(2);
	// At exactly 3, the far map's threshold excludes that instance.
	expect(result.counts).toEqual([3, 2, 0]);
});

test('WebGL2 preserves distances, stable ordering, stride and an independent output buffer', () => {
	const all = fixture(5);
	const reaches = [50, 200, 800];
	const bands = reaches.concat(Infinity).map(() => [] as number[]);
	const {eye, smallest} = viewer;

	for (let i = 0; i < all.length; i += 5) {
		const row = Array.from(all.subarray(i, i + 5));
		const distance = Math.hypot(row[0] - eye.x, row[1] - eye.y, row[2] - eye.z);

		if (0.9 * row[3] >= distance * smallest) bands[reaches.filter(reach => distance > reach).length].push(...row);
	}

	const counts = reaches.map((_, i) => bands.slice(0, i + 1).flat().length / 5);
	expect(thinOut(all, 5, 0.9, eye, smallest, reaches)).toEqual({instances: new Float32Array(bands.flat()), counts});

	const unfiltered = thinOut(all, 5, 0.9, eye, 0, []);
	expect(unfiltered.instances).toEqual(all);
	expect(unfiltered.instances.buffer).not.toBe(all.buffer);
	expect(unfiltered.counts).toEqual([]);
});
