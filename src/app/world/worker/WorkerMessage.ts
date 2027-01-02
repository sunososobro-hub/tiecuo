import type {BridgeRules, FootbridgeRules} from "../../../../mapmoor/bridges";
import type {GroundChoices} from "~/lib/tile-processing/tile3d/groundMaterials";
import type {FittingRules} from "~/lib/tile-processing/tile3d/fittings";
import type {StreamBedRules} from "../../../../mapmoor/earthworks";
import type {CanalRules} from "~/lib/tile-processing/tile3d/trenches";
import type {RiverRules} from "~/lib/tile-processing/tile3d/rivers";
import type {VillageRoadRules} from "~/lib/tile-processing/tile3d/villageRoads";
import type {MapTagRules} from "~/lib/tile-processing/tile3d/mapTags";
import type {MappedPlaces} from "~/lib/tile-processing/tile3d/mappedTemples";
import type {StreetTreeRules} from "~/lib/tile-processing/tile3d/streetTrees";
import type {BarrierRoomRules, StairRules, StreetOptions} from "../../../../mapmoor/roads";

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
		/** Address of the line of the scenery train, where it is driven (#1163) */
		trainLine?: string;
		/** Address of the index of the landmarks beside that line, where they are shown (#1539) */
		lineLandmarks?: string;
		/** The island of the scenery mode is on the map (#1031) */
		hasIsland?: boolean;
		/** The ground of its town (`readLands`), for the tiles that have it (#1194) */
		townLand?: (ArrayBuffer | null)[];
		groundChoices?: GroundChoices;
		roadBridges?: BridgeRules;
		footbridges?: FootbridgeRules;
		streetTrees?: StreetTreeRules;
		/** What lies on the drains along the streets (mapmoor#196) */
		drainCovers?: StreetOptions['drainCovers'];
		villageRoads?: VillageRoadRules | null;
		streamBeds?: Partial<StreamBedRules> | null;
		barrierRoom?: Partial<BarrierRoomRules> | null;
		mapTags?: MapTagRules | null;
		stairs?: Partial<StairRules> | null;
		canals?: CanalRules | null;
		rivers?: RiverRules | null;
		filledWoods?: boolean;
		forestTypes?: boolean;
		kerbPaint?: boolean;
		mappedPlaces?: MappedPlaces;
		fittings?: FittingRules | null;
		height?: Float64Array;
	}

	export enum FromWorkerType {
		Success,
		Error,
		RequestHeight,
		/** What hangs on its blocks, after the tile itself: null for nothing (#1330) */
		Fittings
	}

	export interface FromWorker {
		type: FromWorkerType;
		tile: [number, number];
		payload?: any;
		/** Of a request for heights: the finer ones of the island, NaN where there are none */
		isFine?: boolean;
		/** Of a tile: what hangs on its blocks follows */
		hasFittings?: boolean;
	}
}
