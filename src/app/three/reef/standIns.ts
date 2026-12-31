import * as THREE from 'three/webgpu';

// Stand-ins for the life of the reef (#1032), grown by rules until the models of meshmoor#455 are there. This game's own
// code, no one else's. Once `scenery.snorkel.life` names a model for every kind, this file goes. There is no stand-in for
// the turtle: it waits for its model. Meters, +Y up, fish and ray with the nose to +Z

export type Kind = 'coral' | 'fan' | 'tube' | 'barrel' | 'grass' | 'rock' | 'fish' | 'manta';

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

const color = new THREE.Color();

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

/** A round stem from `from` to `to`, `thick` at the foot and `thin` at the end */
function addStem(shape: Shape, from: any, to: any, thick: number, thin: number, tint: number, sides: number = 5): void {
	const along = to.clone().sub(from).normalize();
	const side = new THREE.Vector3(1, 0, 0).cross(along).lengthSq() > 0.01 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
	const a = side.cross(along).normalize();
	const b = along.clone().cross(a);

	addSheet(shape, 1, sides, tint, (u, v) => {
		const radius = thick + (thin - thick) * v;
		const angle = u * Math.PI * 2;
		const [c, s] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
		const p = from.clone().lerp(to, v).addScaledVector(a, c).addScaledVector(b, s);

		return [p.x, p.y, p.z, 0.7 + v * 0.3];
	});
}

/** Branches that fork `forks` times; `flat` keeps them in one plane, as a fan */
function addBranches(shape: Shape, random: () => number, forks: number, flat: boolean, tint: number): void {
	const grow = (from: any, way: any, length: number, thick: number, left: number): void => {
		const to = from.clone().addScaledVector(way, length);

		addStem(shape, from, to, thick, thick * 0.7, tint, flat ? 3 : 4);

		if (!left) {
			return;
		}

		for (const lean of [-1, 1]) {
			const next = way.clone();

			next.x += lean * (0.35 + random() * 0.4);
			next.z += flat ? 0 : (random() - 0.5) * 1.3;
			next.y += 0.25;
			grow(to, next.normalize(), length * (0.7 + random() * 0.2), thick * 0.7, left - 1);
		}
	};

	grow(new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(0, 1, 0), 0.3, flat ? 0.035 : 0.07, forks);
}

const shapes: Record<Kind, (shape: Shape, random: () => number) => void> = {
	coral: (shape, random) => addBranches(shape, random, 3, false, 0xe0866a),
	fan: (shape, random) => addBranches(shape, random, 4, true, 0xb2588a),
	tube: (shape, random) => {
		for (let i = 0; i < 6; i++) {
			const foot = new THREE.Vector3((random() - 0.5) * 0.35, -0.05, (random() - 0.5) * 0.35);
			const top = foot.clone().add(new THREE.Vector3(foot.x * 0.6, 0.3 + random() * 0.5, foot.z * 0.6));

			// widening to an open mouth
			addStem(shape, foot, top, 0.045, 0.07, 0xd9b44a, 8);
		}
	},
	barrel: shape => addSheet(shape, 6, 12, 0x96584a, (u, v) => {
		// up the outside and down into the mouth
		const [radius, height] = [[0.2, -0.05], [0.33, 0.14], [0.38, 0.34], [0.33, 0.52], [0.25, 0.6], [0.18, 0.54], [0.04, 0.3]][Math.round(v * 6)];
		const angle = u * Math.PI * 2;
		const ribbed = radius * (1 + 0.08 * Math.sin(angle * 6));

		return [Math.cos(angle) * ribbed, height, Math.sin(angle) * ribbed, v > 0.75 ? 0.45 : 0.75 + v * 0.3];
	}),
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
	fish: shape => {
		// the body, the back darker than the belly
		addSheet(shape, 7, 8, 0xc9d4d6, (u, v) => {
			const angle = u * Math.PI * 2;
			const full = Math.sin(Math.PI * Math.min(0.97, 0.06 + v * 0.9)) * (v < 0.15 ? 0.6 + v * 2.6 : 1);

			return [Math.cos(angle) * 0.022 * full, Math.sin(angle) * 0.055 * full, -0.11 + v * 0.26, 1 - 0.55 * Math.max(0, Math.sin(angle))];
		});
		addSheet(shape, 1, 2, 0xe0b23c, (u, v) => [0, (u - 0.5) * (0.03 + 0.09 * (1 - v)), -0.17 + v * 0.07 + Math.abs(u - 0.5) * 0.02 * (1 - v)]);
		addSheet(shape, 1, 2, 0xe0b23c, (u, v) => [0, 0.045 + v * 0.035 * u, -0.05 + u * 0.09]);
	},
	manta: shape => {
		// two sides of one flat diamond, dark on top and light below; many squares across, for the wings bend
		for (const top of [1, -1]) {
			addSheet(shape, 8, 16, top > 0 ? 0x2f3a48 : 0xc8cfd0, (u, v) => {
				const out = u * 2 - 1;
				const wing = 1 - Math.abs(out);
				const front = 0.12 + 0.45 * wing - 0.1 * out * out;
				const back = -0.1 - 0.35 * wing * wing;
				const thick = top * 0.09 * wing * wing * Math.sin(Math.PI * v);

				// the order of the lower side is the other way round
				return [out * top * 1.1, thick, top > 0 ? back + (front - back) * v : back + (front - back) * v];
			});
		}

		addStem(shape, new THREE.Vector3(0, 0, -0.4), new THREE.Vector3(0, 0, -1.3), 0.025, 0.004, 0x2f3a48, 4);
	}
};

export function buildStandIn(kind: Kind, seed: number = 1): {geometry: any; material: any} {
	const shape: Shape = {positions: [], colors: [], indices: []};

	shapes[kind](shape, createRandom(seed));

	const geometry = new THREE.BufferGeometry();

	geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.positions, 3));
	geometry.setAttribute('color', new THREE.Float32BufferAttribute(shape.colors, 3));
	geometry.setIndex(shape.indices);
	geometry.computeVertexNormals();
	geometry.computeBoundingSphere();

	return {geometry, material: new THREE.MeshLambertNodeMaterial({vertexColors: true, side: THREE.DoubleSide})};
}
