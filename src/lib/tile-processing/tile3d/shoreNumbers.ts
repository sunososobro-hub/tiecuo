import type {GroundMaterialNumbers} from "../../../../mapmoor/roads";
import type {ShoreMaterialNumbers} from "../../../../mapmoor/shore";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

/** The pictures of what lies along the water, under mapmoor's names for it */
export const ShoreNumbers: ShoreMaterialNumbers & Pick<GroundMaterialNumbers, 'quay_concrete'> = {
	water: ProjectedTextures.Water, shore: ProjectedTextures.Shore, concrete: ProjectedTextures.Concrete,
	quay_concrete: ProjectedTextures.QuayConcrete
};

// What mapmoor marks and the shaders read (`getShoreMarks`). The shaders are made before the map code comes, so the numbers
// are written here as well: shoreNumbers.test.ts

/** Added to the V of the top of a curb with a road beside it; materials.ts paints it */
export const StripeMark = 64;
/** The sea has a height of its own (#780): this much is added to it, so that the shader can tell it from what lies on the ground */
export const SeaLevelFlag = 10000;
/** The same for rivers that stand lower than their banks (mapmoor#214). One that is narrow lies on the land where the squares of the ground are ten meters wide */
export const RiverLevelFlag = 20000;
export const NarrowRiverFlag = 30000;
/** In V, where other water has 0 to 1 for how much of a town it is: `waterBank.ts` draws a ditch from here on */
export const DitchFlag = 2;
