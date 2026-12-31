import type {WaterFlow as Flow, WaterOnTile} from "../../../../mapmoor/shore";
import getMapmoor from "~/lib/mapmoor";

// Which way water runs, and how steeply (#248). The rules are mapmoor's (src/tile3d/shore/flow.ts there)
export type {FlowLine, WaterOnTile} from "../../../../mapmoor/shore";

type WaterFlow = Flow;

const WaterFlow = {
	/** Null when no water of this tile runs anywhere. The size of a tile is mapmoor's */
	create: (
		own: WaterOnTile, loadAround: () => Promise<WaterOnTile[]>, getHeights: (positions: Float64Array) => Promise<Float64Array>, _size: number, scale: number
	): Promise<WaterFlow | null> => getMapmoor().createWaterFlow({own, loadAround, getHeights, scale})
};

export default WaterFlow;
