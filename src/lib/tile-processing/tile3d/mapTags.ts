import type {VectorExtraName} from "../../../../mapmoor/vector";

/** What of the tags the map tiles got in 2027-01 is used (mapmoor#162): `mapTags` of config.json */
export interface MapTagRules {
	/** No paving stones on the side of a road where the map says there is no sidewalk */
	sidewalks: boolean;
	/** Shops, offices and industry on the map make a town, as far as `villageRoads.settlement.landuse` names them */
	landUses: boolean;
	/** The retaining walls of the map stand where it has them */
	retainingWalls: boolean;
	/** No shop sign on a hotel or guest house */
	lodgings: boolean;
}

/** The layers of the tiles those need, besides the ones other rules ask for */
export function getMapTagLayers(tags?: MapTagRules | null): VectorExtraName[] {
	return (['landUses', 'retainingWalls'] as const).filter(name => tags?.[name]);
}
