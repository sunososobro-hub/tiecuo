import type {GetHeights} from "../../../mapmoor/earthworks";
import getMapmoor from "~/lib/mapmoor";

/** The untouched land of a tile where it is known finer than elsewhere. The code is mapmoor's */
interface FineLand {
	getAt(x: number, z: number): number | null;
}

const FineLand = {
	/** Null if nothing finer is known anywhere in the tile */
	load: (getHeights: GetHeights): Promise<FineLand | null> => getMapmoor().loadFineLand(getHeights)
};

export default FineLand;
