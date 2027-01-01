/**
 * Where the wood stands (#250), for the dense wood of the new engine: one number per pixel, how many meters it is from
 * there to the nearest open place; less than 0 on the open place itself. Trees keep a few meters away, shrubs and
 * silvergrass grow up to the road.
 *
 * The rules are mapmoor's (`getForestRoom`, `readForestRoom`). These numbers are asked for before it has come, so they are
 * written here as well: `forestRoom.test.ts` holds them against its `getForestRoomGrid`
 */

/** Pixels per tile side with one more on each side, the same as in `BuiltUpLand`. Rows go north, columns east */
export const RoomSize = 256;
/** What 255 and 0 of a pixel stand for. Meters */
export const RoomReach = 16;
export const RoomLowest = -4;
