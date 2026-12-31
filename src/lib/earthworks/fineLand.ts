import {CellSize, getCornerWeights, LevelSquares, TileCells} from "~/lib/earthworks/grid";

/** Squares along one side of a cell: the coarsest of the fine grids, so that nothing on the land has to be cut finer */
const Squares = LevelSquares[LevelSquares.length - 1];
const Square = CellSize / Squares;
const Around = 2 * Squares;
const Side = TileCells * Squares + Around * 2 + 1;

/** As `LandHeights` of a tile, where the land is known four times as fine: the island of the scenery mode (#1031) */
export default class FineLand {
	private constructor(private readonly heights: Float64Array) {}

	/** @param getHeights takes x, z pairs in the tile; NaN where it knows nothing finer. Null if that is so everywhere */
	public static async load(getHeights: (positions: Float64Array) => Promise<Float64Array>): Promise<FineLand | null> {
		const positions = new Float64Array(Side * Side * 2);

		for (let i = 0; i < Side * Side; i++) {
			positions[i * 2] = (i % Side - Around) * Square;
			positions[i * 2 + 1] = (Math.floor(i / Side) - Around) * Square;
		}

		const heights = await getHeights(positions);

		return heights.every(Number.isNaN) ? null : new FineLand(heights);
	}

	/** Meters, null where it is not known */
	public getAt(x: number, z: number): number | null {
		const [atX, atZ] = [x / Square + Around, z / Square + Around];

		if (Math.min(atX, atZ) < 0 || Math.max(atX, atZ) >= Side - 1) {
			return null;
		}

		const [cornerX, cornerZ] = [Math.floor(atX), Math.floor(atZ)];
		const height = getCornerWeights(cornerX, cornerZ, atX - cornerX, atZ - cornerZ).reduce((sum, weight, i) =>
			weight === 0 ? sum : sum + weight * this.heights[(cornerZ + (i >> 1)) * Side + cornerX + (i & 1)], 0);

		return Number.isNaN(height) ? null : height;
	}
}
