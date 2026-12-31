import {TileCells} from "~/lib/earthworks/grid";

// The square all geometry of a tile is made in. Not settings: the tiles are cut like this and the buffers of the
// earthworks count these cells, so whoever draws the land has to follow. The game's numbers are held to it in
// app/world/worker/gameHooks.test.ts

/** Side of a tile of zoom 16, Mercator meters */
export const TileSize = 611.4962158203125;
/** Cells of the drawn land along one side of a tile. What lies on the ground is cut along them, or it would go through a slope */
export const TerrainCells = TileCells;
