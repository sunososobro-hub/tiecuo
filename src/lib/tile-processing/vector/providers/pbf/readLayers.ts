import getMapmoor from "~/lib/mapmoor";
import PBFTile from "~/lib/tile-processing/vector/providers/pbf/PBFTile";

/** The layers as a map tile has them */
export default function readLayers(data: ArrayBuffer): PBFTile {
	return getMapmoor().readVectorTileLayers(data);
}
