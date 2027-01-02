import getMapmoor from "~/lib/mapmoor";
import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import type {Earthworks} from "../../../../mapmoor/earthworks";
import type {WaterFlow} from "../../../../mapmoor/shore";
import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import toBox from "~/lib/tile-processing/tile3d/toBox";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";

// Ditches with a depth (#1156). mapmoor digs them (`digDitches`, src/tile3d/shore/ditches.ts there); here they are only put into the tile,
// beside the flat strips of `createDitches`, which stay for the distance

/** Meters from the land to the bed of a small ditch */
export const TrenchDepth = 0.75;
/**
 * A row for each kind that is dug, by the type mapmoor's rules give it; how wide one is comes from the map, or from the rule. Meters.
 * Another kind is another row. Those of earth (`earthDitch`) have none: they are drawn as a small stream, on the land
 */
export const DitchProfiles: Parameters<ReturnType<typeof getMapmoor>['digDitches']>[0]['profiles'] = {
	ditch: {depth: TrenchDepth},
	channel: {depth: 1.8, waterDepth: 0.5, rim: 0.35, pipe: 0.6}
};
/** The wall between a road and a channel beside it, and the railings on that where it is a wide one. Meters */
export const ChannelBarriers: Parameters<ReturnType<typeof getMapmoor>['createRoadBarriers']>[0]['rules'] = {
	beside: 5, wallHeight: 0.7, wallWidth: 0.25, railHeight: 0.5, railFrom: 3, rim: 0.35
};
/** `getShoreMarks` of mapmoor: the V of the water in a trench, and of its concrete, which is less by a quarter of its depth. The shaders are made before the map code comes: trenches.test.ts */
export const TrenchFlag = 3;
export const TrenchMark = -64;

/** What lies over a ditch where both meet, on the ground: there it goes on in a pipe */
export const isCover = ({descriptor: {type, pathType}}: VectorPolyline): boolean => type === 'path' && pathType !== 'runway';

/** @param covers see `isCover` */
export default function digTrenches(
	collection: Tile3DFeatureCollection, ditches: VectorPolyline[], others: VectorPolyline[], flow: WaterFlow, earthworks: Earthworks, scale: number,
	covers: VectorPolyline[] = []
): void {
	if (ditches.length === 0) {
		return;
	}

	const {digDitches, useEarthworks} = getMapmoor();
	const {ground, concrete, opening, depths, cutGround} = useEarthworks(earthworks, () => digDitches({
		lines: <Parameters<typeof digDitches>[0]['lines']>ditches, others: <Parameters<typeof digDitches>[0]['lines']>others, covers: <Parameters<typeof digDitches>[0]['lines']>covers, flow, scale, profiles: DitchProfiles,
		materialNumbers: ShoreNumbers
	}));

	if (!concrete) {
		return;
	}

	collection.projected = cutGround(collection.projected);
	collection.projected.push(...ground.map(toBox));
	collection.hugging.push(toBox(concrete));
	collection.trenches = opening;
	collection.trenchDepths = depths;
}
