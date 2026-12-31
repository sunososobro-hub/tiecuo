import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";

export interface BuildingSize {
	/** Footprint, square meters */
	area: number;
	levels: number;
	/** Box around it, in the coordinates of the mesh */
	minX: number;
	maxX: number;
	minZ: number;
	maxZ: number;
}

/** 估：一層樓高，公尺（和 mapmoor buildingStyle.ts 的透天一樣） */
const LevelHeight = 3.3;

/**
 * Reads the size of one building back from its triangles, because the mesh is all the page gets of it.
 * @param start first vertex
 * @param size number of vertices
 * @param scale map units per meter here
 */
export default function measureBuilding(
	positions: Float32Array,
	start: number,
	size: number,
	scale: number,
	textureIds?: Uint8Array
): BuildingSize {
	let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
	let steelArea = 0;
	let area = 0;
	let bottom = Infinity;
	let top = -Infinity;
	let lowestTop = Infinity;

	// a whole tile is measured in one frame: no array for every triangle (#617)
	for (let v = start; v + 3 <= start + size; v += 3) {
		const at = v * 3;
		const ax = positions[at], ay = positions[at + 1], az = positions[at + 2];
		const bx = positions[at + 3], by = positions[at + 4], bz = positions[at + 5];
		const cx = positions[at + 6], cy = positions[at + 7], cz = positions[at + 8];

		// walls seen from above have no area, so only the roof counts
		const flat = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
		const isSteel = textureIds?.[v] === ExtrudedTextures.RoofMetal;

		minX = Math.min(minX, ax, bx, cx);
		maxX = Math.max(maxX, ax, bx, cx);
		minZ = Math.min(minZ, az, bz, cz);
		maxZ = Math.max(maxZ, az, bz, cz);

		// the corrugated steel on top of a house is not a floor to live on
		if (isSteel) {
			steelArea += flat;
		} else {
			const highest = Math.max(ay, by, cy);

			area += flat;
			bottom = Math.min(bottom, ay, by, cy);
			top = Math.max(top, highest);
			lowestTop = Math.min(lowestTop, highest);
		}
	}

	// on a slope a second ring of walls goes down into the ground: the house starts where that ring ends
	const base = lowestTop < top ? lowestTop : bottom;
	const height = top > base ? (top - base) / scale : 0;

	// the concrete roof is still there under the steel one: the same ground must not count twice
	return {minX, maxX, minZ, maxZ, area: Math.max(area, steelArea) / scale ** 2, levels: Math.max(1, Math.round(height / LevelHeight))};
}
