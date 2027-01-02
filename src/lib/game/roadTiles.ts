// The roads of one tile of our own map for finding the way along them (partmoor `route`), anywhere in the country and long before the
// town there is built. Only reading: who drives where is not decided here
import {clipRoad, RouteRoad} from "../../../partmoor/route/route.js";
import getMapmoor from "../mapmoor";
import type {VectorTile} from "../tile-processing/vector/providers/pbf/VectorTile";

export const RoadZoom = 16;
const WorldSize = 2 * Math.PI * 6378137;
/** Map units of one tile */
export const RoadTileSize = WorldSize / 2 ** RoadZoom;

/** What a metre of each kind of road counts for; kinds that are left out are not driven on at all */
export type RoadCosts = Record<string, number>;

/** x of the map is north, z east; tiles count from the north-west corner */
export const roadTileAt = (x: number, z: number): [number, number] => (
	[Math.floor((z + WorldSize / 2) / RoadTileSize), Math.floor((WorldSize / 2 - x) / RoadTileSize)]
);

/** In map units, each road once: tiles reach over their edge, and what lies there belongs to the next one */
export function readRoads(data: ArrayBuffer, tileX: number, tileY: number, costs: RoadCosts): RouteRoad[] {
	const mapmoor = getMapmoor() as unknown as {
		readVectorTileLayers(data: ArrayBuffer): {layers: {name: string}[]};
		decodeVectorTileLayers(tile: unknown, tagTypes: Readonly<Record<string, number>>, size: number): VectorTile.Tile;
		vectorTileTagTypes: Readonly<Record<string, number>>;
	};
	const all = mapmoor.readVectorTileLayers(data);
	// the houses are most of a tile, and nobody drives through them
	const tile = mapmoor.decodeVectorTileLayers({...all, layers: all.layers.filter(({name}) => name === 'highways')}, mapmoor.vectorTileTagTypes, 1);
	const north = WorldSize / 2 - tileY * RoadTileSize;
	const west = tileX * RoadTileSize - WorldSize / 2;
	const box = {left: north - RoadTileSize, right: north, top: west, bottom: west + RoadTileSize};
	const roads: RouteRoad[] = [];

	for (const {tags, geometry} of tile.layers.get('highways')?.features ?? []) {
		const cost = tags.type === 'path' ? costs[String(tags.pathType)] : undefined;

		if (cost !== undefined) {
			for (const line of geometry as VectorTile.LineStringGeometry) {
				const points = line.map(([x, y]): [number, number] => [north - y * RoadTileSize, west + x * RoadTileSize]);

				clipRoad(points, box).forEach(piece => roads.push({points: piece, oneway: tags.oneway === true || tags.oneway === 'true', cost}));
			}
		}
	}

	return roads;
}
