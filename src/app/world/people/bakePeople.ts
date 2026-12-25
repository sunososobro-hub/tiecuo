/**
 * meshmoor's people have bones; this renderer draws only still meshes. So every picture of a motion is skinned once
 * here, and walking is showing one still mesh after another.
 */
export interface PosedMesh {
	position: Float32Array;
	normal: Float32Array;
}

export interface Person {
	indices: Uint32Array;
	uv: Float32Array;
	poses: Record<string, PosedMesh[]>;
}

const Influences = 4;

interface GLB {
	json: any;
	read: (accessor: number) => number[];
}

function openGLB(buffer: ArrayBuffer): GLB {
	const view = new DataView(buffer);
	const jsonLength = view.getUint32(12, true);
	const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
	const binary = 20 + jsonLength + 8;
	const sizes: Record<string, number> = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};
	const types: Record<number, [number, (o: number) => number]> = {
		5121: [1, (o: number): number => view.getUint8(o)],
		5123: [2, (o: number): number => view.getUint16(o, true)],
		5125: [4, (o: number): number => view.getUint32(o, true)],
		5126: [4, (o: number): number => view.getFloat32(o, true)]
	};

	const read = (index: number): number[] => {
		const accessor = json.accessors[index];
		const bufferView = json.bufferViews[accessor.bufferView];
		const [bytes, get] = types[accessor.componentType];
		const size = sizes[accessor.type];
		const stride = bufferView.byteStride ?? bytes * size;
		const start = binary + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
		const values: number[] = [];

		for (let i = 0; i < accessor.count; i++) {
			for (let j = 0; j < size; j++) {
				values.push(get(start + i * stride + j * bytes));
			}
		}

		return values;
	};

	return {json, read};
}

/** Column-major matrix of translation, rotation (quaternion) and scale */
function compose(t: number[], [x, y, z, w]: number[], [sx, sy, sz]: number[]): number[] {
	return [
		(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
		2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
		2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
		t[0], t[1], t[2], 1
	];
}

function multiply(a: number[], b: number[]): number[] {
	const out = new Array<number>(16);

	for (let c = 0; c < 4; c++) {
		for (let r = 0; r < 4; r++) {
			out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
		}
	}

	return out;
}

/** Value of one animated property at a moment. Rotations are blended the short way and normalized */
function sample(times: number[], values: number[], size: number, time: number): number[] {
	let next = times.findIndex(t => t >= time);
	next = next === -1 ? times.length - 1 : next;
	const prev = Math.max(0, next - 1);
	const span = times[next] - times[prev];
	const k = span > 0 ? Math.min(1, Math.max(0, (time - times[prev]) / span)) : 1;
	const a = values.slice(prev * size, prev * size + size);
	const b = values.slice(next * size, next * size + size);
	const sign = size === 4 && a.reduce((sum, v, i) => sum + v * b[i], 0) < 0 ? -1 : 1;
	const out = a.map((v, i) => v * (1 - k) + b[i] * sign * k);

	if (size === 4) {
		const length = Math.hypot(...out) || 1;
		return out.map(v => v / length);
	}

	return out;
}

/**
 * @param model one person (`guest_1_mid.glb`)
 * @param clips `people_clips.glb`; bones are matched by name
 * @param frames how many still pictures to take of each motion
 */
export default function bakePerson(model: ArrayBuffer, clips: ArrayBuffer, frames: Record<string, number>): Person {
	const body = openGLB(model);
	const motion = openGLB(clips);
	const nodes: any[] = body.json.nodes;
	const parents = new Array<number>(nodes.length).fill(-1);
	nodes.forEach((node, i) => (node.children ?? []).forEach((child: number) => parents[child] = i));

	const primitive = body.json.meshes[0].primitives[0];
	const joints: number[] = body.json.skins[0].joints;
	const inverseBind = body.read(body.json.skins[0].inverseBindMatrices);
	const position = body.read(primitive.attributes.POSITION);
	const normal = body.read(primitive.attributes.NORMAL);
	const vertexJoints = body.read(primitive.attributes.JOINTS_0);
	const weights = body.read(primitive.attributes.WEIGHTS_0);

	const bake = (tracks: Map<string, number[]>): PosedMesh => {
		const world: number[][] = [];
		const getWorld = (i: number): number[] => {
			if (!world[i]) {
				const node = nodes[i];
				const local = node.matrix ?? compose(
					tracks.get(`${node.name}.translation`) ?? node.translation ?? [0, 0, 0],
					tracks.get(`${node.name}.rotation`) ?? node.rotation ?? [0, 0, 0, 1],
					node.scale ?? [1, 1, 1]
				);
				world[i] = parents[i] < 0 ? local : multiply(getWorld(parents[i]), local);
			}

			return world[i];
		};
		const bones = joints.map((joint, i) => multiply(getWorld(joint), inverseBind.slice(i * 16, i * 16 + 16)));
		const outPosition = new Float32Array(position.length);
		const outNormal = new Float32Array(normal.length);

		for (let v = 0; v < position.length / 3; v++) {
			const p = v * 3;

			for (let i = 0; i < Influences; i++) {
				const weight = weights[v * Influences + i];

				if (!weight) {
					continue;
				}

				const m = bones[vertexJoints[v * Influences + i]];

				for (let r = 0; r < 3; r++) {
					outPosition[p + r] += weight * (m[r] * position[p] + m[4 + r] * position[p + 1] + m[8 + r] * position[p + 2] + m[12 + r]);
					outNormal[p + r] += weight * (m[r] * normal[p] + m[4 + r] * normal[p + 1] + m[8 + r] * normal[p + 2]);
				}
			}

			const length = Math.hypot(outNormal[p], outNormal[p + 1], outNormal[p + 2]) || 1;
			outNormal[p] /= length;
			outNormal[p + 1] /= length;
			outNormal[p + 2] /= length;
		}

		return {position: outPosition, normal: outNormal};
	};

	const poses: Record<string, PosedMesh[]> = {};

	for (const [name, count] of Object.entries(frames)) {
		const animation = motion.json.animations.find((a: any) => a.name === name);

		if (!animation) {
			throw new Error(`No motion ${name}`);
		}

		const channels = animation.channels.map((channel: any) => {
			const sampler = animation.samplers[channel.sampler];

			return {
				key: `${motion.json.nodes[channel.target.node].name}.${channel.target.path}`,
				size: channel.target.path === 'rotation' ? 4 : 3,
				times: motion.read(sampler.input),
				values: motion.read(sampler.output)
			};
		});
		const duration = Math.max(...channels.map((c: any) => c.times[c.times.length - 1]));

		poses[name] = Array.from({length: count}, (_, frame) => bake(new Map(
			channels.map((c: any) => [c.key, sample(c.times, c.values, c.size, frame / count * duration)])
		)));
	}

	return {
		indices: new Uint32Array(body.read(primitive.indices)),
		uv: new Float32Array(body.read(primitive.attributes.TEXCOORD_0)),
		poses
	};
}
