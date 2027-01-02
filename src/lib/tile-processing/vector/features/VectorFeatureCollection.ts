import VectorNode from "~/lib/tile-processing/vector/features/VectorNode";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import VectorArea from "~/lib/tile-processing/vector/features/VectorArea";
import type {
	CrossingDescriptor, MappedPaint, ParkDescriptor, VectorExtra, VectorFeatureCollection as MapmoorCollection, WorshipDescriptor
} from "../../../../../mapmoor/vector";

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
	/** Red and yellow lines a city has mapped, which only mapmoor's `createRoadSurface` looks into (mapmoor#175). Absent where there are none */
	kerbPaint?: MappedPaint | null;
	/** Only where they are asked for (`vectorReader.ts`), and absent where there are none */
	landUses?: MapmoorCollection['landUses'];
	retainingWalls?: MapmoorCollection['retainingWalls'];
	/** Hotels and guest houses: a layer of zoom 14 */
	lodgings?: MapmoorCollection['lodgings'];
	/** Zebra crossings, parks and places of worship, only where asked for (`setExtraLayers`). Absent where there are none */
	crossings?: VectorExtra<VectorNode, CrossingDescriptor>[];
	parks?: VectorExtra<VectorArea, ParkDescriptor>[];
	worship?: VectorExtra<VectorNode | VectorArea, WorshipDescriptor>[];
}
