import type {Coast, GetHeight, RoadLine, Strip} from "../../../mapmoor/earthworks";
import getMapmoor from "~/lib/mapmoor";

export type {RoadLine} from "../../../mapmoor/earthworks";

/** Roads as they are built: level from side to side, and even along the way. The code is mapmoor's */
export default function getRoadStrips(
	roads: RoadLine[], tileSize: number, getNatural: GetHeight, quays: Pick<Coast, 'getQuay'> = null
): Strip[] {
	return getMapmoor().getRoadStrips(roads, tileSize, getNatural, quays);
}
