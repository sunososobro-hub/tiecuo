import type {Outbreak} from "~/lib/game/story/scenario";
import type {BridgeRules, FootbridgeRules} from "~/lib/tile-processing/tile3d/bridges";
import type {GroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";

export namespace WorkerMessage {
	export enum ToWorkerType {
		Start,
		Height
	}

	export interface ToWorker {
		type: ToWorkerType;
		tile: [number, number];
		overpassEndpoint?: string;
		isTerrainHeightEnabled?: boolean;
		hasEarthworks?: boolean;
		isForestDense?: boolean;
		hasTrain?: boolean;
		/** The player's house in the survival story (#1148) */
		storyHome?: Outbreak['home'];
		/** Address of the line of the scenery train, where it is driven (#1163) */
		trainLine?: string;
		/** The island of the scenery mode is on the map (#1031) */
		hasIsland?: boolean;
		/** The ground of its town (`readLand`), for the tiles that have it (#1194) */
		townLand?: ArrayBuffer;
		groundChoices?: GroundChoices;
		roadBridges?: BridgeRules;
		footbridges?: FootbridgeRules;
		height?: Float64Array;
	}

	export enum FromWorkerType {
		Success,
		Error,
		RequestHeight
	}

	export interface FromWorker {
		type: FromWorkerType;
		tile: [number, number];
		payload?: any;
		/** Of a request for heights: the finer ones of the island, NaN where there are none */
		isFine?: boolean;
	}
}
