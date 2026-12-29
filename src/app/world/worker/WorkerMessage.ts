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
		groundChoices?: GroundChoices;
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
	}
}
