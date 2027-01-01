import type {GetHeights} from "../../../mapmoor/earthworks";
import getMapmoor from "~/lib/mapmoor";

/** The untouched land of a tile, asked for once. The code is mapmoor's */
interface LandHeights {
	getAt(x: number, z: number): number;
}

const LandHeights = {
	load: (getHeights: GetHeights): Promise<LandHeights> => getMapmoor().loadLandHeights(getHeights)
};

export default LandHeights;
