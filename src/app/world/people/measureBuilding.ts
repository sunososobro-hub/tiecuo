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

/** 估：一層樓高，公尺（和 buildingStyle.ts 的透天一樣） */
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
	const box = {minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity};
	let steelArea = 0;
	let area = 0;
	let bottom = Infinity;
	let top = -Infinity;
	let lowestTop = Infinity;

	for (let v = start; v + 3 <= start + size; v += 3) {
		const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions.subarray(v * 3, v * 3 + 9);

		// walls seen from above have no area, so only the roof counts
		const flat = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
		const isSteel = textureIds?.[v] === ExtrudedTextures.RoofMetal;

		box.minX = Math.min(box.minX, ax, bx, cx);
		box.maxX = Math.max(box.maxX, ax, bx, cx);
		box.minZ = Math.min(box.minZ, az, bz, cz);
		box.maxZ = Math.max(box.maxZ, az, bz, cz);

		// the corrugated steel on top of a house is not a floor to live on
		if (isSteel) {
			steelArea += flat;
		} else {
			area += flat;
			bottom = Math.min(bottom, ay, by, cy);
			top = Math.max(top, ay, by, cy);
			lowestTop = Math.min(lowestTop, Math.max(ay, by, cy));
		}
	}

	// on a slope a second ring of walls goes down into the ground: the house starts where that ring ends
	const base = lowestTop < top ? lowestTop : bottom;
	const height = top > base ? (top - base) / scale : 0;

	// the concrete roof is still there under the steel one: the same ground must not count twice
	return {...box, area: Math.max(area, steelArea) / scale ** 2, levels: Math.max(1, Math.round(height / LevelHeight))};
}
