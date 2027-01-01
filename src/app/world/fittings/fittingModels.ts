import {HouseBuilder} from "~/app/objects/models/HouseModels";
import type {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import parseGLB, {GLBGeometry} from "~/app/objects/models/parseGLB";
import ModelLibrary from "~/app/world/ModelLibrary";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import {FittingKind} from "~/lib/tile-processing/tile3d/fittings";
import houseParts from "~/resources/houseParts.json";

// The parts of the townhouses (meshmoor `house_parts`) as they hang on a plain wall: its front is z = 0

type Level = 'near' | 'far';

/** Names in `houseParts.json` */
const PartsOf: Record<FittingKind, string[]> = {
	windowWide: ['window_wide'],
	windowHalf: ['window_half'],
	windowBath: ['window_bath'],
	windowWideCaged: ['window_wide', 'grille_wide'],
	windowHalfCaged: ['window_half', 'grille_half'],
	coolerSplit: ['ac_split'],
	coolerBox: ['ac_window'],
	tank: ['water_tank'],
	tankFlat: ['water_tank_flat']
};
/** The windows are made to sit in a hole, 8 to 19 cm behind the front: here they stand on the wall */
const WindowOut = 0.205;
/** As on the townhouses */
const CageColor = 0xDCDEDB;
/** The library has these for the distance; of `window_wide` there is only the middle one */
const FarFiles: Record<string, string> = {window_wide: '_mid'};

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

async function loadPart(name: string, level: Level): Promise<GLBGeometry> {
	if (level === 'far') {
		const {path} = (houseParts as unknown as Record<string, {path: string}>)[name];

		try {
			return parseGLB(await ModelLibrary.loadRemote(path.replace(/\.glb$/, `${FarFiles[name] ?? '_far'}.glb`), true));
		} catch (e) {
			// The library cannot be reached: only the finer one has a copy
		}
	}

	return ModelLibrary.loadHousePart(name);
}

export function buildFitting(names: string[], parts: GLBGeometry[]): ModelSourceBuffers {
	const builder = new HouseBuilder(null);
	const [min, max] = [new Vec3(Infinity, Infinity, Infinity), new Vec3(-Infinity, -Infinity, -Infinity)];

	parts.forEach((part, i) => {
		const isWindow = names[i].startsWith('window');

		builder.addPart(isWindow ? dropBack(part) : part, [0, 0, isWindow ? WindowOut : 0], CageColor);
	});

	const model = builder.build(new AABB3D(min, max));

	for (let i = 0; i < model.position.length; i += 3) {
		const [x, y, z] = model.position.subarray(i, i + 3);

		min.set(Math.min(min.x, x), Math.min(min.y, y), Math.min(min.z, z));
		max.set(Math.max(max.x, x), Math.max(max.y, y), Math.max(max.z, z));
	}

	return model;
}

export default async function loadFitting(kind: FittingKind, level: Level): Promise<ModelSourceBuffers> {
	return buildFitting(PartsOf[kind], await Promise.all(PartsOf[kind].map(name => loadPart(name, level))));
}
