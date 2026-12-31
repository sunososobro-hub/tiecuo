import CombinedVectorFeatureProvider from "~/lib/tile-processing/vector/providers/CombinedVectorFeatureProvider";
import VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import getMapmoor from "~/lib/mapmoor";

// What the streams and paths of a tile really are, by what lies around them (mapmoor#43): a "stream" between houses is a ditch,
// a "path" out in the land is bare earth. The rules are in mapmoor, `docs/neighbours.md`; here only the tiles around are fetched

type Surroundings = ReturnType<ReturnType<typeof getMapmoor>['getSurroundings']>;

/** What tiles say as neighbours: each is asked for by up to eight others */
const Known: Map<string, Promise<Surroundings | null>> = new Map();
const MaxKnown = 100;

/**
 * The lines of the tile with their types, cut where these change. To be called before anything changes the tile
 * @param toWorld moves the nodes of a tile as it comes to where the tile being built has them
 */
export default async function getJudgedLines(
	map: VectorFeatureCollection, provider: Pick<CombinedVectorFeatureProvider, 'getFeaturesOfTypes'>,
	x: number, y: number, zoom: number, toWorld: (map: VectorFeatureCollection, x: number, y: number) => void
): Promise<VectorPolyline[]> {
	const {getSurroundings, getTilesToAsk, getNeighbourTileTypes, typeLines} = getMapmoor();
	const own = getSurroundings(map);

	const read = (tx: number, ty: number): Promise<Surroundings | null> => {
		const key = `${zoom}/${tx}/${ty}`;
		let surroundings = Known.get(key);

		if (!surroundings) {
			surroundings = provider.getFeaturesOfTypes(tx, ty, zoom, getNeighbourTileTypes()).then(tile => {
				toWorld(tile, tx, ty);

				return getSurroundings(tile);
			}).catch(() => {
				// Outside the map, or the server cannot be reached: taken for empty land
				Known.delete(key);

				return null;
			});
			Known.set(key, surroundings);

			if (Known.size > MaxKnown) {
				Known.delete(Known.keys().next().value);
			}
		}

		return surroundings;
	};

	const around = await Promise.all(getTilesToAsk(own, y).map(async ([dx, dy]) => ({dx, dy, surroundings: await read(x + dx, y + dy)})));

	return <VectorPolyline[]>typeLines(map, y, around.filter(({surroundings}) => surroundings !== null), {own});
}

/** A stream that runs in concrete, drawn by `DitchHandler` and not as water with a bank */
export const isDitch = ({descriptor}: VectorPolyline): boolean => descriptor.judged?.type === 'ditch';
