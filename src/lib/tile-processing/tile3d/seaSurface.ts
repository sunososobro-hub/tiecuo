import Coast from "~/lib/earthworks/coast";
import Tile3DProjectedGeometry from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

/**
 * Whatever lies on the ground has y = 0 and takes its height from there. The sea has a height of its own (#780): this
 * much is added to it, so that the shader can tell the one from the other
 */
export const SeaLevelFlag = 10000;

/** Lets the water of the sea lie level instead of on the ground. Rivers and ponds stay as they are */
export default function levelSea(
	projected: Pick<Tile3DProjectedGeometry, 'positionBuffer' | 'normalBuffer' | 'uvBuffer' | 'textureIdBuffer'>[], coast: Coast
): void {
	const getSea = (position: Float32Array, k: number): number => coast.getSea(position[k * 3], position[k * 3 + 2]);

	for (const {positionBuffer: position, normalBuffer: normal, uvBuffer: uv, textureIdBuffer: ids} of projected) {
		for (let i = 0; i < ids.length; i += 3) {
			const isShore = ids[i] === ProjectedTextures.Shore;

			// Of a shore the land side is there too, U is below 0
			if (!isShore && ids[i] !== ProjectedTextures.Water || isShore && [0, 1, 2].every(k => uv[(i + k) * 2] <= 0)) {
				continue;
			}

			const [a, b, c] = [getSea(position, i), getSea(position, i + 1), getSea(position, i + 2)];

			if (a === 0 || b === 0 || c === 0) {
				continue;
			}

			for (let k = i; k < i + 3; k++) {
				const sea = k === i ? a : k === i + 1 ? b : c;

				position[k * 3 + 1] = SeaLevelFlag + (sea === 1 ? 0 : coast.getSurface(position[k * 3], position[k * 3 + 2], sea));
				// No bank of a road reaches into it, see ShoreHandler
				normal[k * 3] = 0;
			}
		}
	}
}

/**
 * The water's edge is drawn by its distance from the corners of large triangles, and wavers. At a quay the wall hides
 * where the water ends, so it goes on behind that. After `getWaterMap`, which goes by the same distance
 */
export function reachWalls(projected: Pick<Tile3DProjectedGeometry, 'positionBuffer' | 'uvBuffer' | 'textureIdBuffer'>[], coast: Coast): void {
	for (const {positionBuffer: position, uvBuffer: uv, textureIdBuffer: ids} of projected) {
		if (ids[0] !== ProjectedTextures.Shore) {
			continue;
		}

		for (let i = 0; i < ids.length; i++) {
			if (uv[i * 2] <= 0 && position[i * 3 + 1] > SeaLevelFlag / 2 && coast.isAtWall(position[i * 3], position[i * 3 + 2])) {
				uv[i * 2] = 0.05;
			}
		}
	}
}
