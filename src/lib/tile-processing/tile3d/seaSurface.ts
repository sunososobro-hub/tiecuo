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
	for (const {positionBuffer: position, normalBuffer: normal, uvBuffer: uv, textureIdBuffer: ids} of projected) {
		for (let i = 0; i < ids.length; i += 3) {
			const isShore = ids[i] === ProjectedTextures.Shore;

			// Of a shore the land side is there too, U is below 0
			if (!isShore && ids[i] !== ProjectedTextures.Water || isShore && [0, 1, 2].every(k => uv[(i + k) * 2] <= 0)) {
				continue;
			}

			const corners = [i, i + 1, i + 2].map(k => {
				const [x, z] = [position[k * 3], position[k * 3 + 2]];

				return {k, x, z, sea: coast.getSea(x, z)};
			});

			if (corners.some(({sea}) => sea === 0)) {
				continue;
			}

			for (const {k, x, z, sea} of corners) {
				position[k * 3 + 1] = SeaLevelFlag + coast.getSurface(x, z, sea);
				// No bank of a road reaches into it, see ShoreHandler
				normal[k * 3] = 0;
			}
		}
	}
}
