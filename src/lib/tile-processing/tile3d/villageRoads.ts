import type {RoadWallRules, RoadWalls, VillageRules} from "../../../../mapmoor/roads";
import type {SettlementMap, SettlementOptions, SettlementRules} from "../../../../mapmoor/settlement";
import type {Tile3DProviderParams} from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import type VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import getMapmoor from "~/lib/mapmoor";
import MathUtils from "~/lib/math/MathUtils";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import * as townKinds from "~/resources/townKinds.json";

// Roads through villages (mapmoor#162): no sidewalks, red lines and drains, plain poles, and upright walls where a hill is held. The rules are in
// mapmoor (`docs/geometry.md`); here are the numbers of this game and what kind of district a place is in

/** `villageRoads` of config.json. What is left out is as in mapmoor's `getSettlementDefaults`, `getVillageDefaults` and `getRoadWallDefaults` */
export interface VillageRoadRules {
	settlement: Partial<SettlementRules>;
	village: Partial<VillageRules>;
	/** Null for no walls */
	walls: Partial<RoadWallRules> | null;
}

/** The letters of townKinds.json (tools/town-kinds.mjs): 區, 市, 鎮, 鄉 */
const Kinds: Record<string, string> = {d: 'district', c: 'city', t: 'town', s: 'township'};
const kinds = {...townKinds};
let rows: string[] = null;

/** One letter for each square of a row, from the west: "3s2." is "sss.." */
const unpack = (row: string): string => row.replace(/(\d+)(.)/g, (_, count, letter) => letter.repeat(+count));

/** The name in mapmoor's `region`; null at sea */
export function getDistrictKind(lat: number, lon: number): string | null {
	rows ??= kinds.rows.map(unpack);

	return Kinds[rows[Math.floor((lat - kinds.south) / kinds.size)]?.[Math.floor((lon - kinds.west) / kinds.size)]] ?? null;
}

/** For a tile whose corner lies there, meters of the map */
export const getSettlementOptions = ({settlement}: VillageRoadRules, corner: {x: number; y: number}): SettlementOptions => ({
	rules: settlement,
	getRegion: (x, z): string | null => {
		const {lat, lon} = MathUtils.meters2degrees(x + corner.x, z + corner.y);

		return getDistrictKind(lat, lon);
	}
});

/** @param map with what lies on the ground only */
export const buildRoadWalls = (
	{walls, village}: VillageRoadRules, map: VectorFeatureCollection, settlement: SettlementMap, scale: number,
	getHeights: Tile3DProviderParams['heightPromise'], things: {x: number; z: number}[]
): Promise<RoadWalls | null> => walls ? getMapmoor().createRoadWalls({
	map, settlement, scale, getHeights, things, rules: walls, steady: village.steady, materialNumbers: MaterialNumbers,
	retainingWalls: map.retainingWalls,
	// old concrete with the stains of rain, and no picture more
	material: 'sea_wall'
}) : Promise.resolve(null);
