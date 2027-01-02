import getMapmoor from "~/lib/mapmoor";
import type Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import hangWalls from "~/lib/tile-processing/tile3d/hangWalls";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import toBox from "~/lib/tile-processing/tile3d/toBox";
import type {Coast} from "../../../../mapmoor/earthworks";
import type {RiverRules as AllRules, ShoreOnTile} from "../../../../mapmoor/shore";

// Rivers on flat land that stand lower than their banks (mapmoor#214). mapmoor works it all out (`createRivers`, docs/ground.md there); the land goes
// down with the earthworks, and here the water and its walls are put into the tile

/** Of config.json: numbers of mapmoor's `getRiverDefaults` this game has otherwise */
export type RiverRules = Partial<AllRules>;

/** Map units beyond the tile: what runs there still changes the land in it */
const Near = 90;

/** Before anything more is asked of the tiles around: most have no river */
export const getRiversNear = (shores: ShoreOnTile[], size: number): boolean => shores.some(({rivers = []}) => rivers.some(({points}) =>
	[0, 1].every(k => points.some(p => p[k] > -Near) && points.some(p => p[k] < size + Near))));

type GetHeight = (x: number, z: number) => number;

/** The ground as streams have it: in a river it is the water of that, or the walls and the bed below it would count as steps of the stream. Map units */
export const getHeightByRiver = (coast: Coast, getHeight: GetHeight, isThere: (x: number, z: number) => boolean = (x, z): boolean => coast.isInRiver(x, z)): GetHeight =>
	(x, z) => isThere(x, z) && coast.getRiver(x, z) > 0 ? coast.getSurface(x, z) : getHeight(x, z);

/** The same for many places, in meters */
export function getHeightsByRiver(
	coast: Coast | null, getHeights: (positions: Float64Array) => Promise<Float64Array>, scale: number
): (positions: Float64Array) => Promise<Float64Array> {
	return !coast?.hasRivers ? getHeights : async (positions): Promise<Float64Array> => {
		const surfaces = Array.from({length: positions.length / 2}, (_, i) => {
			const [x, z] = [positions[i * 2], positions[i * 2 + 1]];

			return coast.isInRiver(x, z) && coast.getRiver(x, z) > 0 ? coast.getSurface(x, z) / scale : null;
		});

		// The positions are gone after this
		return (await getHeights(positions)).map((height, i) => surfaces[i] ?? height);
	};
}

/** After `levelSea`, before the map of the water is made */
export default function addRivers(collection: Tile3DFeatureCollection, coast: Coast, scale: number): void {
	const {levelRivers, getRiverWalls} = getMapmoor();
	const walls = getRiverWalls({coast, scale, materialNumbers: ShoreNumbers});

	levelRivers({projected: collection.projected, coast, materialNumbers: ShoreNumbers});

	if (walls) {
		collection.hugging.push(toBox(walls));
	}
}
