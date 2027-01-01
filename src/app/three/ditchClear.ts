import {ProjectedTextures as T} from "~/lib/tile-processing/tile3d/textures";
import {DitchFlag} from "~/lib/tile-processing/tile3d/shoreNumbers";
import getMapmoor from "~/lib/mapmoor";
import type {GroundPiece} from "~/app/three/grassLand";

// Where nothing grows beside a ditch: the rule and the index are mapmoor's (its docs/placement.md). Here only which triangles of this
// game's ground are the flat strip of a ditch. The V of other water is 0 to 1

type DitchClear = NonNullable<ReturnType<ReturnType<typeof getMapmoor>['createDitchClear']>>;

/** Null where the tile has no ditch. @param scale map units in a meter */
export default function getDitches(trenches: Float32Array | null, pieces: GroundPiece[], scale: number): DitchClear | null {
	return getMapmoor().createDitchClear(
		trenches, pieces, scale, ({uv, normalId}, i) => normalId[i * 4 + 3] === T.Shore && uv[i * 2 + 1] >= DitchFlag
	);
}

export type {DitchClear};
