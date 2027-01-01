import {joinParts, StairHouse} from "~/app/objects/models/HouseModels";
import type {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import {FittingKind} from "~/lib/tile-processing/tile3d/fittings";
import houseParts from "~/resources/houseParts.json";

// The parts of the townhouses (meshmoor `house_parts`) as they hang on a plain wall: its front is z = 0

/** Names in `houseParts.json` */
export const PartsOf: Record<FittingKind, string[]> = {
	windowWide: ['window_wide'],
	windowHalf: ['window_half'],
	windowBath: ['window_bath'],
	windowWideCaged: ['window_wide', 'grille_wide'],
	windowHalfCaged: ['window_half', 'grille_half'],
	coolerSplit: ['ac_split'],
	coolerBox: ['ac_window'],
	tank: ['water_tank'],
	tankFlat: ['water_tank_flat'],
	stairHouse: ['stair_house'],
	tinRoom: ['tin_room']
};
/** The windows are made to sit in a hole, 8 to 19 cm behind the front: here they stand on the wall */
const WindowOut = 0.205;
/** The rooms have their door at z = 0 and all of them behind it: so far forward their middle is there, as of a tank */
const RoomOut: Record<string, number> = {stair_house: 1.465, tin_room: 2.56};
/** As on the townhouses. Rooms of sheet metal are the green of houseRecipes.ts */
const CageColor = 0xDCDEDB;
const RoomColors: Record<string, number> = {stair_house: StairHouse, tin_room: 0x5B8F78};
/** The simpler ones of the library: nobody gets closer than a storey to them. Of `window_wide` there is only the middle one */
const Simple: Record<string, string> = {window_wide: '_mid'};

/** Cages and air conditioners: bars and fins that only flicker from further off */
export const isFine = (kind: FittingKind): boolean => /Caged$|^cooler/.test(kind);
/** Windows lie flat on the wall, and of the bars of a cage the shadow is too thin to see */
export const hasShadow = (kind: FittingKind): boolean => !kind.startsWith('window');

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

async function loadPart(name: string): Promise<GLBGeometry> {
	const {path} = (houseParts as unknown as Record<string, {path: string}>)[name];

	try {
		return parseGLB(await ModelLibrary.loadRemote(path.replace(/\.glb$/, `${Simple[name] ?? '_far'}.glb`), true));
	} catch (e) {
		// The library cannot be reached: only the finer one has a copy
		return ModelLibrary.loadHousePart(name);
	}
}

export function buildFitting(names: string[], parts: GLBGeometry[]): ModelSourceBuffers {
	return joinParts(parts.map((part, i) => (
		names[i].startsWith('window') ? {part: dropBack(part), out: WindowOut} : {part, out: RoomOut[names[i]] ?? 0}
	)), RoomColors[names[0]] ?? CageColor);
}

export default async function loadFitting(kind: FittingKind): Promise<ModelSourceBuffers> {
	return buildFitting(PartsOf[kind], await Promise.all(PartsOf[kind].map(loadPart)));
}
