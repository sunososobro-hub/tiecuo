import type {ShoreMaterialNumbers} from "../../../../mapmoor/shore";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

/** The pictures of what lies along the water, under mapmoor's names for it */
export const ShoreNumbers: ShoreMaterialNumbers = {
	water: ProjectedTextures.Water, shore: ProjectedTextures.Shore, concrete: ProjectedTextures.Concrete
};
