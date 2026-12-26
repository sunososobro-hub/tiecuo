import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";

/** Sharper pictures of the walls one walks up to (#407): color, normal and mask for each. Files of meshmoor `base/textures/facade` */
const Sets: [number, string][] = [
	[ExtrudedTextures.FacadeGlass, 'nearGlass'],
	[ExtrudedTextures.FacadeStoneWall, 'nearStoneWall'],
	[ExtrudedTextures.FacadeStoneWindow, 'nearStoneWindow'],
	[ExtrudedTextures.FacadeTileWall, 'nearTileWall'],
	[ExtrudedTextures.FacadeTileWindow, 'nearTileWindow']
];

export const NearPictures: string[] = Sets.flatMap(([, name]) => [`${name}Diffuse`, `${name}Normal`, `${name}Mask`]);

/** From this far the close-up pictures fade in, and from this near they are all there is, meters */
export const NearFrom = 60;
export const NearFull = 35;

/** For every texture id of the houses: the layers of its close-up pictures and 1, or zeros when it has none */
export function getNearTable(layers: number[][]): number[][] {
	return Array.from({length: Object.keys(ExtrudedTextures).length}, (_, id) => {
		const set = Sets.findIndex(([texture]) => texture === id);

		return set < 0 ? [0, 0, 0, 0] : [...layers[set], 1];
	});
}
