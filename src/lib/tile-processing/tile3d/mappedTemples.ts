import type {VectorReader} from "~/lib/tile-processing/vector/providers/vectorReader";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import getMapmoor from "~/lib/mapmoor";
import type {VectorExtraName} from "../../../../mapmoor/vector";
import type {ParkRoom, ParkRules, TempleMap, TempleRules} from "../../../../mapmoor/places";
import type {CrossingRules} from "../../../../mapmoor/roads";

/** Of what the map says about places, what the tiles go by; null: as without it. `{}` of rules is mapmoor's usual numbers */
export interface MappedPlaces {
	/** Zebra crossings where the map has them (mapmoor#172) */
	crossings: Partial<CrossingRules> | null;
	/** A building at a place of worship looks like a temple (mapmoor#173) */
	temples: Partial<TempleRules> | null;
	/** Grass, trees and benches in the parks of the map (mapmoor#173) */
	parks: (Partial<Omit<ParkRules, 'room'>> & {room?: Partial<ParkRoom>}) | null;
}

// Which buildings are temples by the places of worship on the map (mapmoor#173, docs/temples-and-parks.md there). Here only the tiles
// around are fetched: a building on the edge is a temple on both tiles that draw it, or on none

/** The layers of the tiles those need: what is not asked for is not read */
export function getExtraLayers(places?: MappedPlaces): VectorExtraName[] {
	const wanted: [unknown, VectorExtraName][] = [[places?.crossings, 'crossings'], [places?.temples, 'worship'], [places?.parks, 'parks']];

	return wanted.filter(([rules]) => rules).map(([, layer]) => layer);
}

/** What the tiles say as neighbours: each is asked for by up to eight others */
const Known: Map<string, Promise<TempleMap | null>> = new Map();
const MaxKnown = 100;

/**
 * To be called before anything changes the houses (`planTown`). The areas of the tile, temples among them marked as such
 * @param toWorld moves the nodes of a tile as it comes to where the tile being built has them
 */
export default async function markMappedTemples(
	map: VectorFeatureCollection, provider: Pick<VectorReader, 'getFeaturesOfTypes'>,
	x: number, y: number, zoom: number, toWorld: (map: VectorFeatureCollection, x: number, y: number) => void, rules: Partial<TempleRules>
): Promise<VectorArea[]> {
	const {markTemples, getTempleTilesToAsk, getTempleTileTypes} = getMapmoor();

	const read = (tx: number, ty: number): Promise<TempleMap | null> => {
		const key = `${zoom}/${tx}/${ty}`;
		let tile = Known.get(key);

		if (!tile) {
			tile = provider.getFeaturesOfTypes(tx, ty, zoom, getTempleTileTypes()).then(collection => {
				toWorld(collection, tx, ty);

				return <TempleMap><unknown>collection;
			}).catch((): null => {
				// Outside the map, or the server cannot be reached: nothing said there
				Known.delete(key);

				return null;
			});
			Known.set(key, tile);

			if (Known.size > MaxKnown) {
				Known.delete(Known.keys().next().value);
			}
		}

		return tile;
	};

	const own = <TempleMap><unknown>map;
	const around = await Promise.all(getTempleTilesToAsk({map: own, y, rules})
		.map(async ([dx, dy]) => ({dx, dy, map: await read(x + dx, y + dy)})));

	return <VectorArea[]><unknown>markTemples({map: own, y, around: around.filter(tile => tile.map !== null), rules});
}
