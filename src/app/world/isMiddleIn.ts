import Config from "~/app/Config";

/** The parts of a Tile that are needed here */
interface TileWithBuildings {
	extrudedMesh?: {positions: Float32Array};
	buildingOffsetMap?: Map<number, [number, number]>;
}

/** Is this place, in tile coordinates, in the tile itself and not in what it has of its neighbors */
export const isInTile = (x: number, z: number, size: number = Config.TileSize): boolean => x >= 0 && z >= 0 && x < size && z < size;

/**
 * Is the middle of this building in this tile. A tile has the buildings around its edge as well, and may have them with other
 * walls and other neighbors than the next tile does: whoever needs one answer for a building takes it from this tile (#1447)
 */
export default function isMiddleIn({extrudedMesh: {positions}, buildingOffsetMap}: TileWithBuildings, id: number): boolean {
	const [start, size] = buildingOffsetMap.get(id);
	let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;

	for (let i = start * 3; i < (start + size) * 3; i += 3) {
		minX = Math.min(minX, positions[i]);
		maxX = Math.max(maxX, positions[i]);
		minZ = Math.min(minZ, positions[i + 2]);
		maxZ = Math.max(maxZ, positions[i + 2]);
	}

	return isInTile((minX + maxX) / 2, (minZ + maxZ) / 2);
}
