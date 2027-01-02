import {joinParts, StairHouse} from "~/app/objects/models/HouseModels";
import type {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import ModelLibrary from "~/app/world/ModelLibrary";
import {FittingKind} from "~/lib/tile-processing/tile3d/fittings";
import {ManyColored} from "~/lib/tile-processing/tile3d/wallShutters";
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
	pipe: ['drain_pipe'],
	stairHouse: ['stair_house'],
	tinRoom: ['tin_room'],
	shutter: ['shutter']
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
/** A shutter closes a hole, with its curtain 12 cm behind the front: here that is before the painted one, and its box stands on the wall */
const ShutterOut = 0.14;
/** The switch beside it is on the wall itself, which is 4 cm behind the painted one */
const SwitchFrom = 1.855;
const SwitchOut = -0.035;
/** Its library model is 2.75 m high, most painted ones 3.3 m: from here on all is six ribs higher up, with as many ribs more */
const RibHeight = 0.0939;
const MoreRibs = 6;
const RibsFrom = 1.64;
/** Its paint is darker in the library than in the picture of the painted ones */
const ShutterBrightness = 1;
/** The rooms have their door at z = 0 and all of them behind it: so far forward their middle is there, as of a tank */
const RoomOut: Record<string, number> = {stair_house: 1.465, tin_room: 2.56};
/** As on the townhouses. Rooms of sheet metal are the green of houseRecipes.ts, the low wall of a balcony has tiles */
const CageColor = 0xDCDEDB;
const Colors: Record<string, number> = {balcony: 0xCDC3AF, stair_house: StairHouse, tin_room: 0x5B8F78};
/** Hang on no house of parts, so they are not in `houseParts.json`. With a bundled copy of this level */
const Addons: Record<string, string> = {
	balcony: 'styles/taiwan/lowpoly/house_parts/walls/balcony_mid.glb',
	window_trim_wide: 'styles/taiwan/lowpoly/house_parts/windows/window_trim_wide_mid.glb',
	window_trim_half: 'styles/taiwan/lowpoly/house_parts/windows/window_trim_half_mid.glb',
	drain_pipe: 'styles/taiwan/lowpoly/house_parts/utilities/drain_pipe_mid.glb'
};
/** The simpler ones of the library: nobody gets closer than a storey to them. Of `window_wide` there is only the middle one */
const Simple: Record<string, string> = {window_wide: '_mid', door_balcony: '_mid'};

/** Cages and air conditioners: bars and fins that only flicker from further off */
export const isFine = (kind: FittingKind): boolean => /Caged$|^cooler|^pipe/.test(kind);
/** Windows, pipes and shutters lie flat on the wall, and of the bars of a cage the shadow is too thin to see */
export const hasShadow = (kind: FittingKind): boolean => !/^(window|pipe|shutter)/.test(kind);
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
function bend(part: GLBGeometry, move: (x: number, y: number, z: number, corner: number) => [number, number, number]): GLBGeometry {
	const position = new Float32Array(part.position.length);

	for (let i = 0; i < position.length; i += 3) {
		position.set(move(part.position[i], part.position[i + 1], part.position[i + 2], i / 3), i);
	}

	return {...part, position};
}

/** Ribs put in, and the switch on the wall */
function raiseShutter(part: GLBGeometry): GLBGeometry {
	const more = RibHeight * MoreRibs;
	const heightOf = (corner: number): number => part.position[corner * 3 + 1];
	const isOfCurtain = (corner: number): boolean => Boolean(part.tint[corner]) && part.position[corner * 3 + 2] < -0.09;
	const ribs: number[] = [];
	/** The upper edge of the last rib below the cut is as high as the lower edge of the first one over it, and stays */
	const below = new Set<number>();

	for (let i = 0; i < part.indices.length; i += 3) {
		const corners = part.indices.subarray(i, i + 3);

		if (corners.every(corner => isOfCurtain(corner) && heightOf(corner) < RibsFrom + 0.01)) {
			corners.forEach(corner => below.add(corner));

			if (corners.every(corner => heightOf(corner) > RibsFrom - more - 0.01)) {
				ribs.push(...corners);
			}
		}
	}

	const raised = bend(part, (x, y, z, corner) => [
		x, y > RibsFrom - 0.01 && !below.has(corner) ? y + more : y, x > SwitchFrom ? z + SwitchOut - ShutterOut : z
	]);
	const first = part.position.length / 3;
	const copy = (from: Float32Array, move: number = 0): Float32Array => {
		const all = new Float32Array(from.length + ribs.length * 3);

		all.set(from);
		ribs.forEach((corner, i) => {
			all.set(from.subarray(corner * 3, corner * 3 + 3), from.length + i * 3);
			all[from.length + i * 3 + 1] += move;
		});

		return all;
	};

	const position = copy(part.position, more);

	position.set(raised.position);

	return {
		...part, position, normal: copy(part.normal), color: copy(part.color),
		tint: Uint8Array.from([...part.tint, ...ribs.map(() => 1)]),
		indices: Uint32Array.from([...part.indices, ...ribs.map((_, i) => first + i)])
	};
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

	if (name === 'shutter') {
		return {part: raiseShutter(dropBack(part)), out: ShutterOut};
	}

	return name.startsWith('window') ? {part: dropBack(part), out: WindowOut} : {part, out: RoomOut[name] ?? 0};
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
	const hung = parts.map((part, i) => hang(names[i], part));
	const model = joinParts(hung, names[0] === 'shutter' ? 0xFFFFFF : Colors[names[0]] ?? CageColor);

	if (names[0] === 'shutter') {
		const [{part: {tint}}] = hung;

		tint.forEach((isTint, i) => {
			if (isTint) {
				model.uv[i * 2] += ManyColored;

				for (let k = 0; k < 3; k++) {
					model.color[i * 3 + k] = Math.min(1, model.color[i * 3 + k] * ShutterBrightness);
				}
			}
		});
	}

	return model;
}

export default async function loadFitting(kind: FittingKind): Promise<ModelSourceBuffers> {
	return buildFitting(PartsOf[kind], await Promise.all(PartsOf[kind].map(loadPart)));
}
