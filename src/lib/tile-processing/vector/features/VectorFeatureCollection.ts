import VectorNode from "~/lib/tile-processing/vector/features/VectorNode";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import type {MappedPaint} from "../../../../../mapmoor/vector";
import VectorArea from "~/lib/tile-processing/vector/features/VectorArea";

export default interface VectorFeatureCollection {
	nodes: VectorNode[];
	polylines: VectorPolyline[];
	areas: VectorArea[];
	/**
	 * Breakwaters drawn as lines, groynes and sea walls (#1081). Apart from the lines and areas above: nothing that
	 * draws the ground sees them. Absent where there are none
	 */
	seaBarriers?: (VectorPolyline | VectorArea)[];
	/** The stretches that are bridges (#686), see mapmoor's `getRoadBridges`. Absent where there are none */
	bridges?: VectorPolyline[];
	/** What kind of wood grows where, for mapmoor's `readForestType`. Absent in older tiles */
	forestTypes?: Uint8Array | null;
	/** Red and yellow lines a city has mapped, for mapmoor's `createRoadSurface` (mapmoor#175). Absent where there are none */
	kerbPaint?: MappedPaint | null;
}