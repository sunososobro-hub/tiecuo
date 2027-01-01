import {joinParts} from "~/app/objects/models/HouseModels";
import type {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import ModelLibrary from "~/app/world/ModelLibrary";
import {FittingKind} from "~/lib/tile-processing/tile3d/fittings";
import houseParts from "~/resources/houseParts.json";

// The parts of the townhouses (meshmoor `house_parts`) as they hang on a plain wall: its front is z = 0

/** Names in `houseParts.json` */
export const PartsOf: Record<FittingKind, string[]> = {
	windowWide: ['window_wide', 'window_trim_wide'],
	windowHalf: ['window_half', 'window_trim_half'],
	windowBath: ['window_bath'],
	windowWideCaged: ['window_wide', 'window_trim_wide', 'grille_wide'],
	windowHalfCaged: ['window_half', 'window_trim_half', 'grille_half'],
	coolerSplit: ['ac_split'],
	coolerBox: ['ac_window'],
	tank: ['water_tank'],
	tankFlat: ['water_tank_flat'],
	balcony: ['balcony', 'door_balcony'],
	pipe: ['drain_pipe']
};
/** The windows are made to sit in a hole, 8 to 19 cm behind the front: here they stand on the wall */
const WindowOut = 0.205;
/** The frame around it is made to stand around that hole. Here it comes out as far as the window does, and a little more */
const TrimOut = 0.085;
/** The foot of a balcony over the floor line: clear of the shutter of the floor below */
const BalconyUp = 0.2;
/** Its door stands on the wall too, and covers the highest painted windows */
const DoorOut = 0.16;
const DoorHigher = 1.09;
/** As on the townhouses */
const CageColor = 0xDCDEDB;
/** The tiles of the low wall */
const BalconyColor = 0xCDC3AF;
/** Hang on no house of parts, so they are not in `houseParts.json`. With a bundled copy of this level */
const Addons: Record<string, string> = {
	balcony: 'styles/taiwan/lowpoly/house_parts/walls/balcony_mid.glb',
	window_trim_wide: 'styles/taiwan/lowpoly/house_parts/windows/window_trim_wide_mid.glb',
	window_trim_half: 'styles/taiwan/lowpoly/house_parts/windows/window_trim_half_mid.glb',
	drain_pipe: 'styles/taiwan/lowpoly/house_parts/utilities/drain_pipe_mid.glb'
};
/** The simpler ones of the library: nobody gets closer than a storey to them. Of `window_wide` there is only the middle one */
const Simple: Record<string, string> = {window_wide: '_mid', door_balcony: '_mid'};
/** Of a thing that throws a shadow, how much of its box does it for it: inside, or it would stand in its own shadow */
const ShadowInset = 0.04;

/** Cages and air conditioners: bars and fins that only flicker from further off */
export const isFine = (kind: FittingKind): boolean => /Caged$|^cooler|^pipe/.test(kind);
/** Windows and pipes lie flat on the wall, and of the bars of a cage the shadow is too thin to see */
export const hasShadow = (kind: FittingKind): boolean => !kind.startsWith('window') && kind !== 'pipe';
/** What of it throws the shadow: of a balcony not the air between its low wall and the rod with the washing */
export const getShadowBounds = (kind: FittingKind, {min, max}: AABB3D): AABB3D => (
	kind === 'balcony' ? new AABB3D(min, new Vec3(max.x, BalconyUp + 0.82, max.z)) : new AABB3D(min, max)
);

/** Without what faces the wall: nobody sees it from outside, and from a room it would stand before the window of the room */
function dropBack(part: GLBGeometry): GLBGeometry {
	const kept: number[] = [];

	for (let i = 0; i < part.indices.length; i += 3) {
		const corners = part.indices.subarray(i, i + 3);

		if (corners.some(corner => part.normal[corner * 3 + 2] > -0.9)) {
			kept.push(...corners);
		}
	}

	return {...part, indices: new Uint32Array(kept)};
}

/** Every corner of it moved */
function bend(part: GLBGeometry, move: (x: number, y: number, z: number) => [number, number, number]): GLBGeometry {
	const position = new Float32Array(part.position.length);

	for (let i = 0; i < position.length; i += 3) {
		position.set(move(part.position[i], part.position[i + 1], part.position[i + 2]), i);
	}

	return {...part, position};
}

/** As the part hangs on a wall without a hole in it */
function hang(name: string, part: GLBGeometry): {part: GLBGeometry; out: number} {
	if (name.startsWith('window_trim')) {
		// its back stays on the wall, and its sides reach back to there
		return {part: bend(part, (x, y, z) => [x, y, z > 0.002 ? z + TrimOut : 0]), out: 0};
	}

	if (name === 'balcony') {
		return {part: bend(part, (x, y, z) => [x, y + BalconyUp, z]), out: 0};
	}

	if (name === 'door_balcony') {
		return {part: bend(dropBack(part), (x, y, z) => [x, y * DoorHigher + BalconyUp, z]), out: DoorOut};
	}

	return name.startsWith('window') ? {part: dropBack(part), out: WindowOut} : {part, out: 0};
}

async function loadPart(name: string): Promise<GLBGeometry> {
	if (Addons[name]) {
		return parseGLB(await ModelLibrary.loadRemote(Addons[name]));
	}

	const {path} = (houseParts as unknown as Record<string, {path: string}>)[name];

	try {
		return parseGLB(await ModelLibrary.loadRemote(path.replace(/\.glb$/, `${Simple[name] ?? '_far'}.glb`), true));
	} catch (e) {
		// The library cannot be reached: only the finer one has a copy
		return ModelLibrary.loadHousePart(name);
	}
}

export function buildFitting(names: string[], parts: GLBGeometry[]): ModelSourceBuffers {
	return joinParts(parts.map((part, i) => hang(names[i], part)), names.includes('balcony') ? BalconyColor : CageColor);
}

export default async function loadFitting(kind: FittingKind): Promise<ModelSourceBuffers> {
	return buildFitting(PartsOf[kind], await Promise.all(PartsOf[kind].map(loadPart)));
}

/** Nobody sees it: a cube of 1 m that throws the shadows of all of them at once, one draw and not one for each kind */
export function createShadowBox(): ModelSourceBuffers {
	const position: number[] = [], normal: number[] = [], indices: number[] = [];

	for (let axis = 0; axis < 3; axis++) {
		for (const side of [-1, 1]) {
			const at = position.length / 3;

			for (const [u, v] of [[-side, -1], [side, -1], [side, 1], [-side, 1]]) {
				for (let k = 0; k < 3; k++) {
					position.push((k === axis ? side : k === (axis + 1) % 3 ? u : v) / 2);
					normal.push(k === axis ? side : 0);
				}
			}

			indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
		}
	}

	return {
		position: new Float32Array(position), normal: new Float32Array(normal), uv: new Float32Array(position.length / 3 * 2),
		indices: new Uint32Array(indices), boundingBox: new AABB3D(new Vec3(-0.5, -0.5, -0.5), new Vec3(0.5, 0.5, 0.5))
	};
}

/** Where that cube stands for one of them. `place`: as in the instances, x, y, z, scale, turn, wider, higher, deeper */
export function getShadowPlace({min, max}: AABB3D, [x, y, z, scale, turn, ...stretch]: number[]): number[] {
	const [ends, c, s] = [[[min.x, max.x], [min.y, max.y], [min.z, max.z]], Math.cos(turn), Math.sin(turn)];
	const [mx, my, mz] = ends.map(([a, b], i) => (a + b) / 2 * stretch[i] * scale);
	const sizes = ends.map(([a, b], i) => (b - a) * stretch[i] - ShadowInset * 2);
	// How far it is seen goes by the scale: the cube is as large as the longest side, and less so the other ways
	const largest = Math.max(...sizes);

	return [x + c * mx + s * mz, y + my, z + c * mz - s * mx, largest * scale, turn, ...sizes.map(size => size / largest)];
}
