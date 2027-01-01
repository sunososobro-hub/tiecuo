import type {HeightLoader, HeightLoaderParams} from "../../../mapmoor/terrain";
import getMapmoor from "~/lib/mapmoor";

export type {HeightLoaderParams, HeightLoaderTile} from "../../../mapmoor/terrain";

// Gives the class below the members of what it returns
// eslint-disable-next-line @typescript-eslint/no-empty-interface
interface TerrainHeightLoader extends HeightLoader {}

/** Keeps the tiles of heights that somebody uses. The code is mapmoor's */
class TerrainHeightLoader {
	public constructor(params: HeightLoaderParams) {
		return getMapmoor().createHeightLoader(params);
	}
}

export default TerrainHeightLoader;
