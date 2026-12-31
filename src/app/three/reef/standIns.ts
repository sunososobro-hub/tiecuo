/* @license
 * The coral, fan, sponge, fish and manta shapes, the mesh builder and the noise are from Abyssal Garden
 * (https://github.com/Noniv/abyssal-garden, commit a596354, source/src/world.js and math.js):
 *
 * MIT License
 *
 * Copyright (c) 2026 Maksymilian Dendura
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import * as THREE from 'three/webgpu';

// Stand-ins for the life of the reef (#1032, #1106) until the models of meshmoor#455 are there. Once `scenery.snorkel.life`
// names a model for every kind, this file goes. There is no stand-in for the turtle: it waits for its model. Meters, +Y up,
// fish and ray with the nose to +Z. Ported from the project above with fewer segments (it draws far more triangles than a
// phone has to spare here), colours per corner (there they stand in its shaders) and sizes of this sea; grass and rock are
// this game's own.
// A phone gets the few segments (`phone`). A computer gets the project's own for what is near (`near`; its coarser corals), and
// for what is far the same shapes with less on them (`far`), so that nothing changes its outline as one swims up to it

export type Kind = 'coral' | 'fan' | 'tube' | 'barrel' | 'grass' | 'rock' | 'fish' | 'manta';
export type Detail = 'phone' | 'near' | 'far';

/** Always the same row of numbers from 0 to 1 */
export function createRandom(seed: number): () => number {
	let state = seed >>> 0;

	return (): number => {
		state = (state + 0x6d2b79f5) >>> 0;

		let t = Math.imul(state ^ (state >>> 15), 1 | state);

		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface Shape {
	positions: number[];
	colors: number[];
	indices: number[];
}

type Point = [number, number, number];

const color = new THREE.Color();
const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number): number => x < a ? a : x > b ? b : x;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// --- the random stream of each shape and its noise (math.js) ---

/** Each shape starts its own stream, so that they stay independent */
const createStream = (s: number): (() => number) => createRandom((20261110 + Math.imul(s, 7919)) | 0);
const between = (random: () => number, a: number, b: number): number => a + (b - a) * random();

const hash = (x: number, y: number, z: number): number => {
	let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0;

	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const noise = (x: number, y: number, z: number): number => {
	const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
	const [fx, fy, fz] = [x - ix, y - iy, z - iz].map(f => f * f * (3 - 2 * f));
	const layer = (k: number): number => mix(
		mix(hash(ix, iy, k), hash(ix + 1, iy, k), fx), mix(hash(ix, iy + 1, k), hash(ix + 1, iy + 1, k), fx), fy
	);

	return mix(layer(iz), layer(iz + 1), fz);
};

/** Two layers of noise */
const fbm = (x: number, y: number, z: number): number =>
	(0.5 * noise(x, y, z) + 0.25 * noise(x * 2.03 + 17.1, y * 2.03 + 31.7, z * 2.03 + 5.3)) / 0.75;

// --- the mesh builder (math.js) ---

class Mesh {
	public readonly points: Point[] = [];
	/** One number a corner: how light it is, or what else its shape wants to know */
	public readonly aux: number[] = [];
	public readonly indices: number[] = [];

	public v(x: number, y: number, z: number, aux: number = 1): number {
		this.points.push([x, y, z]);
		this.aux.push(aux);
		return this.points.length - 1;
	}

	public tri(a: number, b: number, c: number): void {
		this.indices.push(a, b, c);
	}

	public quad(a: number, b: number, c: number, d: number): void {
		this.indices.push(a, b, c, a, c, d);
	}

	/** A round tube along a line of points */
	public tube(path: Point[], radius: (k: number) => number, sides: number, capEnd: boolean, aux: (k: number) => number): void {
		const rings: number[][] = [];
		let [ux, uy, uz] = [0.31, 0.9, 0.3];

		path.forEach((p, k) => {
			const [a, b] = [path[Math.max(k - 1, 0)], path[Math.min(k + 1, path.length - 1)]];
			let [tx, ty, tz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
			const tl = Math.hypot(tx, ty, tz) || 1;

			[tx, ty, tz] = [tx / tl, ty / tl, tz / tl];

			let [sx, sy, sz] = [uy * tz - uz * ty, uz * tx - ux * tz, ux * ty - uy * tx];
			const sl = Math.hypot(sx, sy, sz) || 1;

			[sx, sy, sz] = [sx / sl, sy / sl, sz / sl];
			[ux, uy, uz] = [ty * sz - tz * sy, tz * sx - tx * sz, tx * sy - ty * sx];

			const r = radius(k);

			rings.push(Array.from({length: sides}, (_, s) => {
				const [c, n] = [Math.cos(s / sides * TAU) * r, Math.sin(s / sides * TAU) * r];

				return this.v(p[0] + sx * c + ux * n, p[1] + sy * c + uy * n, p[2] + sz * c + uz * n, aux(k));
			}));
		});

		for (let k = 0; k < rings.length - 1; k++) {
			for (let s = 0; s < sides; s++) {
				const s2 = (s + 1) % sides;

				this.quad(rings[k][s], rings[k][s2], rings[k + 1][s2], rings[k + 1][s]);
			}
		}

		if (capEnd) {
			const end = path[path.length - 1];
			const c = this.v(end[0], end[1], end[2], aux(path.length - 1));
			const ring = rings[rings.length - 1];

			for (let s = 0; s < sides; s++) {
				this.tri(ring[s], ring[(s + 1) % sides], c);
			}
		}
	}
}

// --- the shapes (world.js) ---

/**
 * A bushy coral, or a flat fan. `near` is the project's own coarser coral: forked three times, three sides, the last branches
 * in two pieces and every end closed. `far` is the same tree with every branch in one open piece. `phone` forks fewer times
 * where the coral is bushy
 */
function meshCoral(fan: boolean, detail: Detail, stream: number): Mesh {
	const random = createStream(stream);
	const rr = (a: number, b: number): number => between(random, a, b);
	const mesh = new Mesh();
	const depth = fan || detail !== 'phone' ? 3 : 2;
	const unit = (v: Point): Point => {
		const l = Math.hypot(...v) || 1;

		return [v[0] / l, v[1] / l, v[2] / l];
	};
	const branch = (p: Point, way: Point, r: number, length: number, left: number): void => {
		let d = way;
		let q = p;

		for (let i = 0; i < 3; i++) {
			d = unit([d[0] + rr(-0.3, 0.3), d[1] + rr(-0.1, 0.3), d[2] + (fan ? rr(-0.05, 0.05) : rr(-0.3, 0.3))]);
			q = [q[0] + d[0] * length / 3, q[1] + d[1] * length / 3, q[2] + d[2] * length / 3];
		}

		const tip: Point = [q[0] + d[0] * r * 1.6, q[1] + d[1] * r * 1.6, q[2] + d[2] * r * 1.6];
		const isClosed = detail === 'near';
		const path = left ? [p, q] : isClosed ? [p, q, tip] : [p, tip];
		// how thick at the foot, after the piece and at the tip of the last one
		const thick = path.length === 3 ? [1, 0.78, 0.36] : [1, left ? 0.6 : 0.36];

		mesh.tube(path, k => r * thick[k] * 1.25, 3, isClosed, () => clamp(1 - (left + 1) / 5, 0, 1));

		if (!left) {
			return;
		}

		const forks = 2 + (random() < 0.5 ? 1 : 0);

		for (let i = 0; i < forks; i++) {
			const next = unit([d[0] + rr(-0.8, 0.8), d[1] + rr(-0.1, 0.5), d[2] + (fan ? rr(-0.08, 0.08) : rr(-0.8, 0.8))]);

			branch(q, next, r * 0.78, length * 0.8, left - 1);
		}
	};
	// stems from the bed: one of a fan, two or three of a coral (always two on a phone)
	const stems = fan ? 1 : detail === 'phone' ? 2 : 2 + Math.floor(random() * 2);

	for (let i = 0; i < stems; i++) {
		branch(
			[rr(-0.08, 0.08), 0, rr(-0.08, 0.08)], unit([rr(-0.5, 0.5), 1, fan ? 0 : rr(-0.5, 0.5)]),
			fan ? 0.06 : 0.08, fan ? 0.5 : 0.45, depth
		);
	}

	return mesh;
}

/** A bunch of tube sponges, each open at the top with a dark throat */
function meshTubes(detail: Detail, stream: number): Mesh {
	const random = createStream(stream);
	const rr = (a: number, b: number): number => between(random, a, b);
	const mesh = new Mesh();
	const [count, segments, sides] = detail === 'near' ? [9, 4, 12] : detail === 'far' ? [9, 1, 5] : [5, 1, 6];

	for (let i = 0; i < count; i++) {
		const [a, r0, h, radius, lean] = [random() * TAU, rr(0, 0.28), rr(0.45, 1.1), rr(0.07, 0.12), rr(0.05, 0.3)];
		const at = (k: number): Point => [Math.cos(a) * (r0 + lean * k * h), h * k, Math.sin(a) * (r0 + lean * k * h)];

		mesh.tube(
			Array.from({length: segments + 1}, (_, k) => at(k / segments)), k => radius * (0.8 + 0.25 * k / segments), sides,
			false, k => 0.35 + 0.65 * k / segments
		);

		const end = at(1);
		const first = mesh.points.length - sides;
		const throat = mesh.v(end[0], end[1] - radius * 1.2, end[2], 0.05);

		for (let s = 0; s < sides; s++) {
			mesh.tri(first + s, first + (s + 1) % sides, throat);
		}
	}

	return mesh;
}

/** Turned on a lathe: `profile` is radius, height and light, from the foot up the outside and down into the mouth */
function meshLathe(profile: Point[], segments: number, lump: number, ribs: number): Mesh {
	const mesh = new Mesh();
	const rings = profile.map(([r, h, light]) => Array.from({length: segments}, (_, s) => {
		const a = s / segments * TAU;
		const radius = r * (1 + lump * (fbm(Math.cos(a) * 1.5 + h * 2, h * 3, Math.sin(a) * 1.5) - 0.5) + 0.07 * Math.cos(ribs * a + h * 1.5));

		return mesh.v(Math.cos(a) * radius, h, Math.sin(a) * radius, light);
	}));

	for (let k = 0; k < rings.length - 1; k++) {
		for (let s = 0; s < segments; s++) {
			const s2 = (s + 1) % segments;

			mesh.quad(rings[k][s], rings[k + 1][s], rings[k + 1][s2], rings[k][s2]);
		}
	}

	return mesh;
}

/** The barrel sponge; the bottom of its foot is left out, it stands in the sea bed */
const BarrelFoot: Point = [0, 0, 0.5];
const Barrel: Point[] = [
	[0.34, 0, 0.6], [0.5, 0.2, 0.85], [0.6, 0.6, 1], [0.55, 0.95, 1], [0.47, 1.08, 1], [0.38, 1.1, 0.9], [0.3, 1, 0.45],
	[0.26, 0.6, 0.15], [0, 0.35, 0.05]
];

/** A manta: half the span is 1 along x, nose to +Z; aux is the place along the span */
function meshManta(detail: Detail): Mesh {
	const mesh = new Mesh();
	const [across, around, pieces, finSides] = detail === 'phone' ? [20, 8, 4, 4] : [72, 22, 8, 6];
	const rings: number[][] = [];

	for (let j = 0; j <= across; j++) {
		const u = j / across * 2 - 1;
		const au = Math.abs(u);
		let front = 0.52 - 0.74 * Math.pow(au, 1.35) + 0.07 * Math.exp(-Math.pow((au - 0.13) / 0.05, 2)) -
			0.05 * Math.exp(-Math.pow(au / 0.05, 2)) - 0.08 * Math.pow(au, 5);
		const back = -0.5 + 0.3 * Math.pow(au, 0.8) + 0.02 - 0.08 * Math.pow(au, 5);

		front = Math.max(front, back + 0.004);

		const thick = 0.08 * Math.pow(1 - au, 1.15) + 0.004 + 0.12 * Math.exp(-Math.pow(u / 0.2, 2));

		rings.push(Array.from({length: around}, (_, k) => {
			const a = k / around * TAU;

			return mesh.v(u, thick * Math.sin(a) * (0.62 + 0.38 * Math.cos(a)), mix(back, front, 0.5 + 0.5 * Math.cos(a)), u);
		}));
	}

	for (let j = 0; j < across; j++) {
		for (let k = 0; k < around; k++) {
			const k2 = (k + 1) % around;

			mesh.quad(rings[j][k], rings[j + 1][k], rings[j + 1][k2], rings[j][k2]);
		}
	}

	// the tail
	mesh.tube(
		Array.from({length: pieces + 1}, (_, i): Point => [0, 0, -0.42 - i * 1.52 / pieces]),
		k => 0.016 * (1 - k * 8 / pieces / 9), 4, true, () => 0
	);

	// the two fins beside the mouth
	for (const side of [-1, 1]) {
		mesh.tube(
			[[side * 0.12, -0.02, 0.48], [side * 0.135, -0.05, 0.6], [side * 0.115, -0.09, 0.69], [side * 0.085, -0.125, 0.74]],
			k => 0.045 * (1 - k / 4.4), finSides, true, () => side * 0.1
		);
	}

	return mesh;
}

/** A small fish, there with its nose to +X; aux is 0 on the tail */
function meshFish(): Mesh {
	const mesh = new Mesh();
	const along = [0.5, 0.3, 0.05, -0.22, -0.34];
	const high = [0.01, 0.13, 0.17, 0.09, 0.035];
	const wide = [0.01, 0.05, 0.065, 0.03, 0.012];
	const rings = along.map((x, i) => Array.from({length: 6}, (_, k) => {
		const a = k / 6 * TAU;

		return mesh.v(x, Math.sin(a) * high[i], Math.cos(a) * wide[i]);
	}));

	for (let i = 0; i < 4; i++) {
		for (let k = 0; k < 6; k++) {
			const k2 = (k + 1) % 6;

			mesh.quad(rings[i][k], rings[i + 1][k], rings[i + 1][k2], rings[i][k2]);
		}
	}

	const [a, b, c, d] = [mesh.v(-0.33, 0, 0, 0), mesh.v(-0.56, 0.2, 0, 0), mesh.v(-0.47, 0, 0, 0), mesh.v(-0.56, -0.2, 0, 0)];

	mesh.tri(a, b, c);
	mesh.tri(a, c, d);
	return mesh;
}

/**
 * Puts a mesh into `shape`, `size` times as large and `foot` meters up; `paint` gives the colour of a corner and how light it
 * is. `turned` brings a nose at +X to +Z
 */
function addMesh(
	shape: Shape, mesh: Mesh, size: number, paint: (point: Point, aux: number) => [number, number], foot: number = 0,
	turned: boolean = false
): void {
	const first = shape.positions.length / 3;

	mesh.points.forEach((point, i) => {
		const [x, y, z] = point;
		const [tint, light] = paint(point, mesh.aux[i]);

		color.set(tint);
		shape.positions.push((turned ? -z : x) * size, y * size + foot, (turned ? x : z) * size);
		shape.colors.push(color.r * light, color.g * light, color.b * light);
	});
	shape.indices.push(...mesh.indices.map(i => first + i));
}

/** Darker where the mesh says so, never black */
const shaded = (tint: number) => (_: Point, aux: number): [number, number] => [tint, 0.4 + aux * 0.6];

/** A surface of `rows` by `columns` squares; `at` says where the point (u, v) lies and how light it is */
function addSheet(
	shape: Shape, rows: number, columns: number, tint: number,
	at: (u: number, v: number) => [number, number, number, number?]
): void {
	const first = shape.positions.length / 3;

	color.set(tint);

	for (let i = 0; i <= rows; i++) {
		for (let j = 0; j <= columns; j++) {
			const [x, y, z, light = 1] = at(j / columns, i / rows);

			shape.positions.push(x, y, z);
			shape.colors.push(color.r * light, color.g * light, color.b * light);
		}
	}

	for (let i = 0; i < rows; i++) {
		for (let j = 0; j < columns; j++) {
			const a = first + i * (columns + 1) + j;
			const b = a + columns + 1;

			shape.indices.push(a, a + 1, b, a + 1, b + 1, b);
		}
	}
}

const shapes: Record<Kind, (shape: Shape, random: () => number, seed: number, detail: Detail) => void> = {
	coral: (shape, _, seed, detail) => addMesh(
		shape, meshCoral(false, detail, 200 + seed - 1), detail === 'phone' ? 0.8 : 0.62, shaded(0xe0866a), -0.05
	),
	fan: (shape, _, seed, detail) => addMesh(shape, meshCoral(true, detail, 201 + seed - 1), 0.6, shaded(0xb2588a), -0.05),
	tube: (shape, _, seed, detail) => addMesh(
		shape, meshTubes(detail, 210 + seed - 1), 0.6, (_point, aux) => [0xd9b44a, aux < 0.1 ? 0.12 : 0.4 + aux * 0.6], -0.05
	),
	barrel: (shape, _random, _seed, detail) => addMesh(
		shape, detail === 'near' ? meshLathe([BarrelFoot, ...Barrel], 18, 0.3, 9) : meshLathe(Barrel, 9, 0.3, 3),
		0.6, shaded(0x96584a), -0.05
	),
	grass: (shape, random) => {
		for (let i = 0; i < 18; i++) {
			const [x, z, turn] = [(random() - 0.5) * 0.7, (random() - 0.5) * 0.7, random() * Math.PI];
			const [tall, bend] = [0.18 + random() * 0.22, (random() - 0.5) * 0.2];

			addSheet(shape, 3, 1, 0x5d9440, (u, v) => {
				const wide = (u - 0.5) * 0.03 * (1 - v * 0.8);

				return [x + Math.cos(turn) * wide + bend * v * v, tall * v, z + Math.sin(turn) * wide, 0.55 + v * 0.45];
			});
		}
	},
	rock: (shape, random) => {
		const phase = [random() * 6, random() * 6, random() * 6];

		addSheet(shape, 6, 10, 0x7d7566, (u, v) => {
			const [round, up] = [u * Math.PI * 2, (v - 0.5) * Math.PI];
			const lumpy = 1 + 0.2 * Math.sin(round * 3 + phase[0]) * Math.cos(up * 4 + phase[1]) + 0.12 * Math.sin(round * 5 + up * 3 + phase[2]);
			const radius = 0.5 * lumpy * Math.cos(up);

			return [Math.cos(round) * radius, 0.3 * lumpy * Math.sin(up) + 0.12, Math.sin(round) * radius, 0.55 + v * 0.5];
		});
	},
	// silver blue, the back darker than the belly, the tail yellow
	fish: shape => addMesh(
		shape, meshFish(), 0.3, ([, y], aux) => aux === 0 ? [0xe0b23c, 1] : [0xc9d4d6, y > 0.01 ? 0.45 : 1], 0, true
	),
	// dark on top and light below; the fins beside the mouth dark all round
	manta: (shape, _random, _seed, detail) => addMesh(
		shape, meshManta(detail), 1.1, ([x, y, z]) => [y < -0.001 && !(z > 0.45 && Math.abs(x) < 0.2) ? 0xc8cfd0 : 0x2f3a48, 1]
	)
};

export function buildStandIn(kind: Kind, seed: number = 1, detail: Detail = 'phone'): {geometry: any; material: any} {
	const shape: Shape = {positions: [], colors: [], indices: []};

	shapes[kind](shape, createRandom(seed), seed, detail);

	const geometry = new THREE.BufferGeometry();

	geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.positions, 3));
	geometry.setAttribute('color', new THREE.Float32BufferAttribute(shape.colors, 3));
	geometry.setIndex(shape.indices);
	geometry.computeVertexNormals();
	geometry.computeBoundingSphere();

	return {geometry, material: new THREE.MeshLambertNodeMaterial({vertexColors: true, side: THREE.DoubleSide})};
}
