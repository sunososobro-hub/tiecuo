import getMapmoor from "~/lib/mapmoor";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";

export type PBFPoint = [number, number];
export type PBFRing = PBFPoint[];
export type PBFPolygon = PBFRing[];

export default class PBFGeometryParser {
	public static convertCommandsToPoints(arr: number[], extent: number, tileSize: number): VectorTile.Point[] {
		return getMapmoor().convertCommandsToPoints(arr, extent, tileSize);
	}

	public static convertCommandsToLineString(arr: number[], extent: number, tileSize: number): VectorTile.Point[][] {
		return getMapmoor().convertCommandsToLineString(arr, extent, tileSize);
	}

	public static convertCommandsToPolygon(arr: number[], extent: number, tileSize: number): VectorTile.Point[][] {
		return getMapmoor().convertCommandsToPolygon(arr, extent, tileSize);
	}
}
