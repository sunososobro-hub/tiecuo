import Config from "~/app/Config";
import type {Tile3DProviderParams} from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";

/** What this game wants of the map code, which knows nothing of the game (#1044). Used in the worker: no page here */
export function getGameParams(): Partial<Tile3DProviderParams> {
	return {
		smoothNormalsAngle: Config.BuildingSmoothNormalsThreshold
	};
}
