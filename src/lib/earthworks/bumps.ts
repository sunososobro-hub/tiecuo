import type {CalmLand, GetBump} from "../../../mapmoor/earthworks";
import getMapmoor from "~/lib/mapmoor";

export type {CalmLand, GetBump} from "../../../mapmoor/earthworks";

/** Uneven banks beside the roads. originX, originZ: south-west corner of the tile. The code is mapmoor's */
export default function createBumps(originX: number, originZ: number, land: CalmLand): GetBump {
	return getMapmoor().createBumps(originX, originZ, land);
}
