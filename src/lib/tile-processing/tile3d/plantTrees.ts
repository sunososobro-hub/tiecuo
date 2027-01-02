import type Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import type {OwnTree} from "~/lib/tile-processing/tile3d/hooks";
import {getTreeTextureScaling} from "~/lib/tile-processing/tile3d/utils";

/** The trees a game plants itself, as the map has its own: broad and tall ones by turns. Heights in meters in, map units out */
export default async function plantTrees(
	trees: OwnTree[], scale: number, getHeights: (positions: Float64Array) => Promise<Float64Array>
): Promise<Tile3DInstance[]> {
	if (!trees.length) {
		return [];
	}

	const grounds = await getHeights(new Float64Array(trees.flatMap(({x, z}) => [x, z])));

	return trees.map(({x, z, height}, i): Tile3DInstance => {
		const textureId = i % 3 === 0 ? 2 : 0;

		return {
			type: 'instance', instanceType: 'tree', x, y: grounds[i] * scale, z, scale: height * getTreeTextureScaling(textureId) * scale,
			rotation: i * 2.4 % (Math.PI * 2), textureId, seed: i % 10 / 10
		};
	});
}
