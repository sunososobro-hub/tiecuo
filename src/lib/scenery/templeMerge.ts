import type {GLBGeometry, GLBImage} from "~/app/objects/models/parseGLB";

// The compound of the temple (#1188) is one model put down many times: walls, columns, roofs. All that is drawn the same
// way becomes one mesh, across models too, so the whole compound costs one draw for each of its materials. The models of
// the library each carry their own copy of the same pictures: one is kept of every picture

export interface Placed {
	glb: GLBGeometry;
	at: number[];
	/** Radians about the upright */
	ry?: number;
	/** One number, or [x, y, z] of the model's own axes, before the turn */
	scale?: number | number[];
}

export interface Merged {
	/** The same for all that is drawn alike */
	key: string;
	image?: GLBImage;
	roughness: number;
	metalness: number;
	cutoff?: number;
	position: Float32Array;
	normal: Float32Array;
	color: Float32Array;
	uv: Float32Array;
	indices: Uint32Array;
}

const hashes: WeakMap<Uint8Array, string> = new WeakMap();

/** The same for the same bytes, whichever file they came in */
export function getPictureKey(bytes: Uint8Array): string {
	let key = hashes.get(bytes);

	if (key === undefined) {
		let hash = 0x811c9dc5;

		for (let i = 0; i < bytes.length; i++) {
			hash = Math.imul(hash ^ bytes[i], 0x01000193);
		}

		key = `${bytes.length}:${hash >>> 0}`;
		hashes.set(bytes, key);
	}

	return key;
}

interface Bucket extends Omit<Merged, 'position' | 'normal' | 'color' | 'uv' | 'indices'> {
	position: number[];
	normal: number[];
	color: number[];
	uv: number[];
	indices: number[];
}

export function mergePlaced(placed: Placed[]): Merged[] {
	const buckets: Map<string, Bucket> = new Map();

	for (const {glb, at, ry = 0, scale = 1} of placed) {
		const [sx, sy, sz] = typeof scale === 'number' ? [scale, scale, scale] : scale;
		const [cos, sin] = [Math.cos(ry), Math.sin(ry)];
		// of every bucket: where each vertex of this model went
		const moved: Map<Bucket, Map<number, number>> = new Map();

		for (const part of glb.parts) {
			const {roughness, metalness, cutoff} = part.material;
			const picture = part.image ? getPictureKey(part.image.bytes) : '';
			const key = [picture, roughness, metalness, cutoff ?? ''].join('|');

			if (!buckets.has(key)) {
				buckets.set(key, {
					key, image: part.image, roughness, metalness, cutoff,
					position: [], normal: [], color: [], uv: [], indices: []
				});
			}

			const bucket = buckets.get(key);

			if (!moved.has(bucket)) {
				moved.set(bucket, new Map());
			}

			const known = moved.get(bucket);

			for (let i = part.start; i < part.start + part.count; i++) {
				const vertex = glb.indices[i];
				let to = known.get(vertex);

				if (to === undefined) {
					to = bucket.position.length / 3;
					known.set(vertex, to);

					const x = glb.position[vertex * 3] * sx;
					const y = glb.position[vertex * 3 + 1] * sy;
					const z = glb.position[vertex * 3 + 2] * sz;
					// across a squeezed model a normal turns the other way round
					const nx = glb.normal[vertex * 3] / sx;
					const ny = glb.normal[vertex * 3 + 1] / sy;
					const nz = glb.normal[vertex * 3 + 2] / sz;
					const length = Math.hypot(nx, ny, nz) || 1;

					bucket.position.push(at[0] + x * cos + z * sin, at[1] + y, at[2] + z * cos - x * sin);
					bucket.normal.push((nx * cos + nz * sin) / length, ny / length, (nz * cos - nx * sin) / length);
					bucket.color.push(glb.color[vertex * 3], glb.color[vertex * 3 + 1], glb.color[vertex * 3 + 2]);
					bucket.uv.push(glb.uv[vertex * 2], glb.uv[vertex * 2 + 1]);
				}

				bucket.indices.push(to);
			}
		}
	}

	return Array.from(buckets.values(), bucket => ({
		...bucket,
		position: new Float32Array(bucket.position),
		normal: new Float32Array(bucket.normal),
		color: new Float32Array(bucket.color),
		uv: new Float32Array(bucket.uv),
		indices: new Uint32Array(bucket.indices)
	}));
}

/**
 * One piece of a model made of loose pieces: the one its first triangle belongs to, moved to stand on the middle of its
 * underside. The moon blocks come as a pair, one each way up, and are thrown one by one
 */
export function getFirstPiece(glb: GLBGeometry): GLBGeometry {
	const places: Map<string, number> = new Map();
	const group: number[] = [];
	const of: number[] = [];
	const find = (a: number): number => {
		while (group[a] !== a) {
			group[a] = group[group[a]];
			a = group[a];
		}

		return a;
	};

	for (let i = 0; i < glb.position.length / 3; i++) {
		const key = [0, 1, 2].map(k => glb.position[i * 3 + k].toFixed(5)).join();

		if (!places.has(key)) {
			places.set(key, group.length);
			group.push(group.length);
		}

		of.push(places.get(key));
	}

	for (let i = 0; i < glb.indices.length; i += 3) {
		const a = find(of[glb.indices[i]]);

		group[find(of[glb.indices[i + 1]])] = a;
		group[find(of[glb.indices[i + 2]])] = a;
	}

	const first = find(of[glb.indices[0]]);
	const indices: number[] = [];
	const parts: GLBGeometry['parts'] = [];

	for (const part of glb.parts) {
		const start = indices.length;

		for (let i = part.start; i < part.start + part.count; i++) {
			if (find(of[glb.indices[i]]) === first) {
				indices.push(glb.indices[i]);
			}
		}

		if (indices.length > start) {
			parts.push({...part, start, count: indices.length - start});
		}
	}

	const min = [Infinity, Infinity, Infinity];
	const max = [-Infinity, -Infinity, -Infinity];

	for (const vertex of indices) {
		for (let k = 0; k < 3; k++) {
			min[k] = Math.min(min[k], glb.position[vertex * 3 + k]);
			max[k] = Math.max(max[k], glb.position[vertex * 3 + k]);
		}
	}

	const middle = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
	const position = glb.position.map((value, i) => value - middle[i % 3]);

	return {...glb, position, indices: new Uint32Array(indices), parts};
}
