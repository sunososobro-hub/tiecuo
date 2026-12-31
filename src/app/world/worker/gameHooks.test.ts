import Config from "~/app/Config";
import {TerrainCells, TileSize} from "~/lib/tile-processing/tile3d/tileGrid";

test('the game draws the land on the grid the map is cut for', () => {
	expect(Config.TileSize).toBe(TileSize);
	// the rings of the terrain: twice as fine where the camera is
	expect(Math.round(Config.TileSize / Config.TerrainRingSize * Config.TerrainRingSegmentCount) * 2).toBe(TerrainCells);
});
