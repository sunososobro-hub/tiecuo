import PBFTile from "~/lib/tile-processing/vector/providers/pbf/PBFTile";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";
import getMapmoor from "~/lib/mapmoor";

export enum TagTypes {
	String,
	Float,
	Double,
	Int,
	UInt,
	SInt,
	Bool
}

export type TagTypesMap = Record<string, TagTypes>;

export default class PBFTileDecoder {
	public static decode(tile: PBFTile, tagTypes: TagTypesMap, tileSize: number): VectorTile.Tile {
		return getMapmoor().decodeVectorTileLayers(tile, tagTypes, tileSize);
	}
}
