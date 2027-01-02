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

/** After `levelSea`, before the map of the water is made */
export default function addRivers(collection: Tile3DFeatureCollection, coast: Coast, scale: number): void {
	const {levelRivers, getRiverWalls} = getMapmoor();
	const walls = getRiverWalls({coast, scale, materialNumbers: ShoreNumbers});

	levelRivers({projected: collection.projected, coast, materialNumbers: ShoreNumbers});

	if (walls) {
		collection.hugging.push(toBox(walls));
	}
}
