// The name of the game: written once, in `title` of src/resources/config.json, and put here when the site is
// built (tools/title.js). Empty in tests, which build nothing.
import {IslandName, isIslandShown} from "../lib/scenery/island";

export const GameName: string = typeof GAME_NAME === 'string' ? GAME_NAME : '';


/** Over the progress bar: the scenery mode (#1031) names its island, nothing of the game of the dead */
export const getCoverName = (): string => isIslandShown() ? IslandName : GameName;
