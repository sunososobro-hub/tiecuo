import {CellSize, getCornerWeights, TileCells} from "~/lib/earthworks/grid";

/** Cells around the tile whose heights are known too: roads are looked at beyond its edge */
const Around = 2;
const Side = TileCells + Around * 2 + 1;

/** The untouched land of a tile: a height for every corner of its cells, and the triangles between them */
export default class LandHeights {
	private constructor(private readonly heights: Float64Array) {}

	/** @param getHeights takes x, z pairs in the tile */
	public static async load(getHeights: (positions: Float64Array) => Promise<Float64Array>): Promise<LandHeights> {
		const positions = new Float64Array(Side * Side * 2);

		for (let i = 0; i < Side * Side; i++) {
			positions[i * 2] = (i % Side - Around) * CellSize;
			positions[i * 2 + 1] = (Math.floor(i / Side) - Around) * CellSize;
		}

		const heights = await getHeights(positions);

		// What is not loaded beyond the edge comes as 0: better the height at the edge than a cliff
		return new LandHeights(heights.map((height, i) => {
			const [x, z] = [i % Side, Math.floor(i / Side)].map(v => Math.max(Around, Math.min(TileCells + Around, v)));

			return height === 0 ? heights[z * Side + x] : height;
		}));
	}

	public getAt(x: number, z: number): number {
		const clamp = (v: number): number => Math.max(-Around, Math.min(TileCells + Around - 1e-6, v / CellSize));
		const [atX, atZ] = [clamp(x), clamp(z)];
		const [cellX, cellZ] = [Math.floor(atX), Math.floor(atZ)];
		const weights = getCornerWeights(cellX, cellZ, atX - cellX, atZ - cellZ);
		const at = (cellZ + Around) * Side + cellX + Around;

		return weights[0] * this.heights[at] + weights[1] * this.heights[at + 1] +
			weights[2] * this.heights[at + Side] + weights[3] * this.heights[at + Side + 1];
	}
}
