import type {EarthworksMap as Changes} from "../../../mapmoor/earthworks";
import getMapmoor from "~/lib/mapmoor";

/** Number of the south-west cell of a tile of zoom 16 */
export const getFirstCell = (tileX: number, tileY: number): [number, number] => getMapmoor().getFirstCell(tileX, tileY);

// Gives the class below the members of what it returns
// eslint-disable-next-line @typescript-eslint/no-empty-interface
interface EarthworksMap extends Changes {}

/** What was built into the land of all loaded tiles. The code is mapmoor's */
class EarthworksMap {
	public constructor() {
		return getMapmoor().createEarthworksMap();
	}
}

export default EarthworksMap;
