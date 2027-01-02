import type {VectorReader} from "~/lib/tile-processing/vector/providers/vectorReader";

// Hotels and guest houses (mapmoor#162). Their layer is one of zoom 14, so one tile of it serves sixteen of those that are built

const LodgingZoom = 14;
const EarthLength = 40075016.68;
const Kept: Map<string, Promise<{x: number; y: number}[]>> = new Map();
const MostKept = 20;

/** Those of the zoom 14 tile around a tile, as places of the tile itself: meters of the map from its south-west corner, x north and y east */
export default async function getLodgings(reader: VectorReader, x: number, y: number, zoom: number): Promise<{x: number; y: number}[]> {
	const step = zoom - LodgingZoom;
	const [bx, by] = [x >> step, y >> step];
	const key = `${bx}/${by}`;
	let big = Kept.get(key);

	if (!big) {
		// A tile of another map of ours may have no such layer, or not be there at all
		big = reader.getFeaturesOfTypes(bx, by, LodgingZoom, ['lodging'])
			.then(collection => (collection.lodgings ?? []).map(({x, y}) => ({x, y})), (): {x: number; y: number}[] => {
				Kept.delete(key);

				return [];
			});
		Kept.set(key, big);

		if (Kept.size > MostKept) {
			Kept.delete(Kept.keys().next().value);
		}
	}

	const size = EarthLength / (1 << zoom);
	const [east, south] = [(x - (bx << step)) * size, (y - (by << step)) * size];

	// As the tiles have it, x is east and y south from the north-west corner of the big one
	return (await big).map(node => ({x: size - (node.y - south), y: node.x - east}))
		.filter(node => node.x > -10 && node.y > -10 && node.x < size + 10 && node.y < size + 10);
}
