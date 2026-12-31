// How the land of a tile meets the sea (#780). The rules are mapmoor's (src/earthworks/coast.ts there)

/** Heights above the sea, which is 0 in the survey. Meters. These numbers: see `grid` */
export const QuayTop = 2;
/** The ground below the water, so that it does not show through it */
export const BedDepth = 0.15;
/** Numbers in `WallBuffers.walls` for one Mercator meter */
export const WallUnit = 256;
