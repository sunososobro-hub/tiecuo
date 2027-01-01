import type {GLBGeometry, GLBImage} from "~/app/objects/models/parseGLB";
import parseGLB from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import readCharacter from "~/app/world/people/readCharacter";
import {SnorkelConfig} from "~/lib/scenery/snorkel";

// The fish and turtles of the library for the garden under water (#1314), as abyssal-garden/bridge/life.js takes them: that page
// has a renderer of its own, so it gets points and pictures and not three.js. Which ones, how big and where is in
// `scenery.snorkel.garden.life` of src/resources/config.json

export interface LifePart {
	/** Position (3 floats), normal (4 signed bytes), colour (4 bytes), place in the picture (2 floats); a turtle: then 4 bones and their shares, bytes */
	vertices: ArrayBuffer;
	indices: Uint32Array;
	picture: Blob;
}

export interface GardenLife {
	/** Dealt out to the schools in turn. One unit from nose to tail; null where the model did not come */
	fish: ({length: number; near: LifePart; far: LifePart} | null)[];
	/** `poses`: three rows of a matrix for each of `Joints` bones at each of `Poses` moments of one stroke, which takes `seconds` */
	turtle: {near: LifePart; far: LifePart; poses: Float32Array; seconds: number} | null;
	turtles: number[][];
	/** Meters within which they have their finer shape, and the share of it on a phone */
	reach: number;
	phone: number;
}

/** What life.js counts on */
export const Poses = 32;
export const Joints = 16;
const Row = 4;

const signed = (value: number): number => Math.round(Math.max(-1, Math.min(1, value)) * 127);
const byte = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 255);

/** @param scale makes one unit of the model one unit there */
export function packPart(mesh: Pick<GLBGeometry, 'position' | 'normal' | 'color' | 'uv' | 'indices'>, {bytes, type}: GLBImage, scale: number = 1, skin?: {joints: Uint8Array; weights: Uint8Array}): LifePart {
	const count = mesh.position.length / 3;
	const stride = skin ? 36 : 28;
	const vertices = new ArrayBuffer(count * stride);
	const view = new DataView(vertices);

	for (let i = 0; i < count; i++) {
		const at = i * stride;

		for (let k = 0; k < 3; k++) {
			view.setFloat32(at + k * 4, mesh.position[i * 3 + k] * scale, true);
			view.setInt8(at + 12 + k, signed(mesh.normal[i * 3 + k]));
			view.setUint8(at + 16 + k, byte(mesh.color[i * 3 + k]));
		}

		view.setFloat32(at + 20, mesh.uv[i * 2], true);
		view.setFloat32(at + 24, mesh.uv[i * 2 + 1], true);

		for (let k = 0; skin && k < 4; k++) {
			view.setUint8(at + 28 + k, skin.joints[i * 4 + k]);
			view.setUint8(at + 32 + k, skin.weights[i * 4 + k]);
		}
	}

	return {vertices, indices: mesh.indices, picture: new Blob([bytes as BlobPart], {type})};
}

export function readFish(buffer: ArrayBuffer): {length: number; part: LifePart} {
	const mesh = parseGLB(buffer);
	const image = mesh.parts[0]?.image;

	if (!image) {
		throw new Error('A fish has its picture inside');
	}

	let [nose, tail] = [-Infinity, Infinity];

	for (let i = 2; i < mesh.position.length; i += 3) {
		nose = Math.max(nose, mesh.position[i]);
		tail = Math.min(tail, mesh.position[i]);
	}

	return {length: nose - tail, part: packPart(mesh, image, 1 / (nose - tail))};
}

type Vector = number[];

/** Quaternion `q` as the three rows of a turn */
const turnRows = ([x, y, z, w]: Vector): Vector[] => [
	[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
	[2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
	[2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
];

/** Rows of `a` after `b`, both three rows of four */
const follow = (a: Vector[], b: Vector[]): Vector[] => a.map(row => [0, 1, 2, 3].map(k =>
	row[0] * b[0][k] + row[1] * b[1][k] + row[2] * b[2][k] + (k === 3 ? row[3] : 0)));

/** What a motion of the file makes of every bone at each of `Poses` moments, all of it once round */
export function bakePoses(buffer: ArrayBuffer, clip: string): {poses: Float32Array; seconds: number} {
	const view = new DataView(buffer);
	const jsonLength = view.getUint32(12, true);
	const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
	const {bones} = readCharacter(buffer);
	const animation = gltf.animations?.find(({name}: {name: string}) => name === clip);

	if (!animation || bones.length > Joints) {
		throw new Error(`No motion ${clip}, or more than ${Joints} bones`);
	}

	const read = (index: number, size: number): Vector[] => {
		const accessor = gltf.accessors[index];
		// turns are kept as whole numbers, moves and times in floats
		const isShort = accessor.componentType === 5122 && accessor.normalized;
		const width = isShort ? 2 : 4;
		const {byteOffset = 0, byteStride = size * width} = gltf.bufferViews[accessor.bufferView];

		if (!isShort && accessor.componentType !== 5126) {
			throw new Error('The motion is in numbers of another kind');
		}

		return Array.from({length: accessor.count}, (_, i) => Array.from({length: size}, (__, k) => {
			const at = 20 + jsonLength + 8 + byteOffset + (accessor.byteOffset ?? 0) + i * byteStride + k * width;

			return isShort ? Math.max(-1, view.getInt16(at, true) / 32767) : view.getFloat32(at, true);
		}));
	};
	const tracks = animation.channels.map(({target, sampler}: any) => {
		const {input, output} = animation.samplers[sampler];

		return {
			bone: bones.findIndex(({name}) => name === gltf.nodes[target.node].name),
			path: target.path as string,
			times: read(input, 1).map(([time]) => time),
			values: read(output, target.path === 'rotation' ? 4 : 3)
		};
	});
	const seconds = Math.max(...tracks.map(({times}: {times: number[]}) => times[times.length - 1]));
	/** Value of a track at a time. The steps are small: a turn can be read like anything else and made whole again */
	const sample = ({times, values}: {times: number[]; values: Vector[]}, time: number): Vector => {
		const next = times.findIndex(t => t >= time);

		if (next <= 0) {
			return values[next === 0 ? 0 : values.length - 1];
		}

		const share = (time - times[next - 1]) / (times[next] - times[next - 1]);
		const [a, b] = [values[next - 1], values[next]];
		const side = a.reduce((sum, value, k) => sum + value * b[k], 0) < 0 && a.length === 4 ? -1 : 1;
		const mixed = a.map((value, k) => value + (b[k] * side - value) * share);
		const size = a.length === 4 ? Math.hypot(...mixed) : 1;

		return mixed.map(value => value / size);
	};
	const poses = new Float32Array(Poses * Joints * 3 * Row);

	for (let moment = 0; moment < Poses; moment++) {
		const time = moment / Poses * seconds;
		const placed: Vector[][] = [];

		bones.forEach(({parent, position, at}, i) => {
			const get = (path: string): Vector => {
				const track = tracks.find((t: {bone: number; path: string}) => t.bone === i && t.path === path);

				return track && sample(track, time);
			};
			const move = get('translation') ?? position;
			const own = turnRows(get('rotation') ?? [0, 0, 0, 1]).map((row, k) => [...row, move[k]]);

			placed[i] = parent < 0 ? own : follow(placed[parent], own);

			// from where the point is at rest
			placed[i].forEach((row, k) => poses.set(
				[row[0], row[1], row[2], row[3] - row[0] * at[0] - row[1] * at[1] - row[2] * at[2]], ((moment * Joints + i) * 3 + k) * Row
			));
		});
	}

	return {poses, seconds};
}

interface Turtle {
	part: LifePart;
	poses: Float32Array;
	seconds: number;
}

function readTurtle(buffer: ArrayBuffer): Turtle {
	const {mesh, picture} = readCharacter(buffer);

	return {part: packPart(mesh as any, picture, 1, mesh as any), ...bakePoses(buffer, 'swim')};
}

async function loadFish({model, size}: {model: string; size: number}): Promise<GardenLife['fish'][number]> {
	const [near, far] = await Promise.all([ModelLibrary.loadModelAs(model, readFish), ModelLibrary.loadModelAs(model, readFish, 'far')]);

	return {length: near.length * size, near: near.part, far: far.part};
}

async function loadTurtle(model: string): Promise<GardenLife['turtle']> {
	const [near, far] = await Promise.all([ModelLibrary.loadModelAs(model, readTurtle), ModelLibrary.loadModelAs(model, readTurtle, 'far')]);

	return {near: near.part, far: far.part, poses: near.poses, seconds: near.seconds};
}

/** Never fails: what does not come is null, and his own fish swim there */
export default async function loadGardenLife(): Promise<GardenLife> {
	const {fish, turtle, turtles, near, phone} = SnorkelConfig.garden.life;
	const orNull = <T>(wanted: Promise<T>): Promise<T | null> => wanted.catch((error): null => {
		console.error('garden life:', error);

		return null;
	});
	const [schools, one] = await Promise.all([
		Promise.all(fish.map(kind => orNull(loadFish(kind)))), turtle ? orNull(loadTurtle(turtle)) : null
	]);

	return {fish: schools.length ? schools : [null], turtle: one, turtles, reach: near, phone};
}
