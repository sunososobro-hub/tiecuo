import Config from "~/app/Config";
import {isOnLandmarkSite} from "~/app/world/landmarks/list";
import {getLandmarkKey} from "~/app/world/landmarks/taipei101";
import {getRoadRank} from "~/lib/game/cars";
import {NonHomeKinds} from "~/lib/game/households";
import {CarRoads, packRoads} from "~/lib/game/traffic";
import {isOnStation} from "~/lib/scenery/train";
import type {TileRoad} from "~/lib/tile-processing/tile3d/hooks";
import type {Tile3DProviderParams} from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";

/** The roads cars drive on (#24) */
const packCarRoads = (roads: TileRoad[]): Float32Array => packRoads(roads
	.filter(({roadClass}) => CarRoads.includes(roadClass))
	.map(({points, half, oneway, roadClass, isBridge}) => ({points, half, oneway, rank: getRoadRank(roadClass), isBridge})));

/**
 * What this game wants of the map code, which knows nothing of the game (#1044). Used in the worker: no page here
 * @param hasLandmarks only the new engine draws the buildings with a model of their own (#462, #466)
 * @param hasTrain the scenery train has stations of its own (#1163)
 */
export function getGameParams(hasLandmarks: boolean, hasTrain: boolean = false): Partial<Tile3DProviderParams> {
	const sites = [
		...(hasLandmarks && getLandmarkKey() ? [isOnLandmarkSite] : []),
		...(hasTrain ? [(x: number, z: number): boolean => isOnStation(x, z)] : [])
	];

	return {
		smoothNormalsAngle: Config.BuildingSmoothNormalsThreshold,
		hooks: {
			packRoads: packCarRoads,
			// Nobody lives there (#30)
			flagBuilding: kind => NonHomeKinds.includes(kind),
			isTaken: sites.length ? (x: number, z: number): boolean => sites.some(isThere => isThere(x, z)) : null
		}
	};
}
