import type {Coast, Earthworks as Works, GetBump, GetHeight, Strip} from "../../../mapmoor/earthworks";
import getMapmoor from "~/lib/mapmoor";

// How the land of a tile is changed by what is built into it. The code is mapmoor's (src/earthworks there)
export type {EarthworksBuffers, Strip} from "../../../mapmoor/earthworks";

/** What a square of a changed cell is like: the bits of `getLie` */
export enum Lie {
	Known = 1,
	Plain = 2,
	Bare = 4,
	HasEdge = 8
}

/** The bank ends this far from the edge of a road. Mercator meters */
export const Reach = 13.5;

// Gives the class below the members of what it returns
// eslint-disable-next-line @typescript-eslint/no-empty-interface
interface Earthworks extends Works {}

class Earthworks {
	/**
	 * @param getNatural height of the untouched land
	 * @param getDetail how much higher that is than on the grid of cells, where it is known finer
	 */
	public constructor(strips: Strip[], getNatural: GetHeight, getBump: GetBump = null, coast: Coast = null, getDetail: GetHeight = null) {
		return getMapmoor().createEarthworks({strips, getNatural, getBump, coast, getDetail});
	}
}

export default Earthworks;
