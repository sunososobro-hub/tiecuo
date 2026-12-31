import type {Coast as Shore, CoastSource} from "../../../mapmoor/earthworks";
import getMapmoor from "~/lib/mapmoor";

// How the land of a tile meets the sea (#780). The rules are mapmoor's (src/earthworks/coast.ts there)
export type {CoastCorner, CoastEdge as Edge, CoastSource, WallBuffers} from "../../../mapmoor/earthworks";

/** Heights above the sea, which is 0 in the survey. Meters. These numbers: see `grid` */
export const QuayTop = 2;
/** The ground below the water, so that it does not show through it */
export const BedDepth = 0.15;
/** Numbers in `WallBuffers.walls` for one Mercator meter */
export const WallUnit = 256;

type Coast = Shore;

const Coast = {
	/** Null where the tile has no sea */
	create: (source: CoastSource): Coast | null => getMapmoor().createCoast(source)
};

export default Coast;
