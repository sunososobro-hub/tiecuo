import type VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import type VectorFeatureCollection from "~/lib/tile-processing/vector/features/VectorFeatureCollection";
import type Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import type {TileLot} from "~/lib/tile-processing/tile3d/hooks";

/** These lie flat, hang, or belong to a house */
const OutOfTheWay = /^(wire|weed|litter|shopSign|house)/;

/** Rough outline: [least x, least z, most x, most z] */
const getBounds = (ring: [number, number][]): number[] => [
	Math.min(...ring.map(([x]) => x)), Math.min(...ring.map(([, z]) => z)),
	Math.max(...ring.map(([x]) => x)), Math.max(...ring.map(([, z]) => z))
];

const getRing = (area: VectorArea): [number, number][] => area.rings[0].nodes.map(({x, y}) => [x, y]);

/**
 * The parking lots of a tile (#1324). In the whole tile they are asphalt like any other: read on their own they can be told from it
 * @param parking the features of the type `parking`, in the coordinates of the tile
 * @param areas what else is there
 * @param instances what stands about in the tile
 */
export default function getParkingLots(parking: VectorFeatureCollection, areas: VectorArea[], instances: Tile3DInstance[]): TileLot[] {
	if (parking.areas.length === 0) {
		return [];
	}

	const buildings = areas.filter(({descriptor}) => descriptor.type === 'building' || descriptor.type === 'buildingPart')
		.map(getRing).map(ring => ({ring, bounds: getBounds(ring)}));

	return parking.areas.map(lot => {
		const outline = getRing(lot);
		const [minX, minZ, maxX, maxZ] = getBounds(outline);

		return {
			outline,
			buildings: [
				...lot.rings.slice(1).map(({nodes}) => nodes.map(({x, y}): [number, number] => [x, y])),
				...buildings.filter(({bounds: [ax, az, bx, bz]}) => ax < maxX && bx > minX && az < maxZ && bz > minZ).map(({ring}) => ring)
			],
			things: instances.filter(({instanceType, x, z}) => x > minX && x < maxX && z > minZ && z < maxZ && !OutOfTheWay.test(instanceType))
				.map(({x, z}): [number, number] => [x, z])
		};
	});
}
