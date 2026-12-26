import Config from "~/app/Config";
import LandCover, {FarthestEdge, Land} from "~/app/three/landCover";

/** Grass goes this far from the road, then thins out over the last part of it. Meters */
const Reach = 40;
/** In a wood the bank is only its sunny edge: what grows further in belongs to the wood (`forest.ts`, #250) */
export const WoodReach = 6;
/** Grass leans over the road from so far in */
const OverRoad = 0.35;
/** Concrete holds the bank as far from a road or house as this, see `getSteepGround` */
const ConcreteReach = 4.6;
/** The patterns on the ground start again every so many meters, as in ThreeRenderSystem */
const PatternSize = Config.TileSize * Config.TerrainDetailUVScale;

const smoothstep = (from: number, to: number, value: number): number => {
	const t = Math.max(0, Math.min(1, (value - from) / (to - from)));

	return t * t * (3 - 2 * t);
};

/** `groundHash` and `groundNoise` of groundNodes.ts, number for number: plants have to know where the shader paints concrete */
export function groundHash(x: number, y: number): number {
	const n = Math.imul(Math.imul(x, 1597334673) ^ Math.imul(y, 3812015801), 1597334673) >>> 0;

	return (n >>> 8) / 16777215;
}

export function groundNoise(x: number, y: number): number {
	const [i, j] = [Math.floor(x), Math.floor(y)];
	const [u, v] = [x - i, y - j].map(f => f * f * (3 - 2 * f));
	const south = groundHash(i, j) * (1 - u) + groundHash(i + 1, j) * u;
	const north = groundHash(i, j + 1) * (1 - u) + groundHash(i + 1, j + 1) * u;

	return south * (1 - v) + north * v;
}

/** Where on the slopes beside roads something may grow, and how dry it is there. For `bankRules` of partmoor; the wood asks the same `LandCover` */
export default class BankGrowth {
	/** From Mercator meters to where the patterns on the ground start */
	private readonly pattern = {x: 0, z: 0};

	public constructor(
		private readonly land: LandCover,
		private readonly getHeight: (x: number, z: number) => number,
		private readonly isWood: (x: number, z: number) => boolean
	) {
	}

	public setPivot(x: number, z: number): void {
		this.pattern.x = x - x % PatternSize;
		this.pattern.z = z - z % PatternSize;
	}

	/** 0 to 1 */
	public getCover(x: number, z: number): number {
		const kind = this.land.getLand(x, z);
		const edge = this.land.getRoadDistance(x, z);

		if (kind === Land.Road) {
			return edge > -OverRoad ? 0.6 : 0;
		}

		if (kind === Land.Built || kind === Land.Taken || edge >= FarthestEdge) {
			return 0;
		}

		const reach = this.isWood(x, z) ? WoodReach : Reach;
		// The end is ragged, not a line along the road
		const ragged = edge + (groundNoise(x / 9, z / 9) - 0.5) * reach * 0.5;
		const cover = smoothstep(reach * 0.75, reach, ragged);

		if (cover >= 1) {
			return 0;
		}

		// Level land and streets are someone else's (#223)
		const steep = smoothstep(0.09, 0.2, this.land.getSteepness(x, z));

		return steep > 0 ? steep * (1 - cover) * (1 - this.getConcrete(x, z) * 0.97) : 0;
	}

	/** How much of the ground is a concrete lattice or sprayed: the sums of `getSteepGround` */
	public getConcrete(x: number, z: number): number {
		const built = this.land.getBuiltDistance(x, z);

		if (built > ConcreteReach || built < 0) {
			return 0;
		}

		const step = 1.5;
		const slope = Math.hypot(
			this.getHeight(x + step, z) - this.getHeight(x - step, z), this.getHeight(x, z + step) - this.getHeight(x, z - step)
		) / (step * 2);

		if (slope < 0.25) {
			return 0;
		}

		const [px, pz] = [x - this.pattern.x, z - this.pattern.z];
		const steepness = slope + (groundNoise(px / 13 + 27, pz / 13 + 27) - 0.5) * 0.35 +
			(groundNoise(px / 3.1 + 51, pz / 3.1 + 51) - 0.5) * 0.15;
		const usage = 1 - built / ConcreteReach + (groundNoise(px / 6 + 91, pz / 6 + 91) - 0.5) * 0.08;

		return smoothstep(0.4, 0.8, smoothstep(0.45, 1.1, steepness)) * smoothstep(0.03, 0.2, usage);
	}

	/** 0 green to 1 straw. High up it is yellower */
	public getDryness(height: number): number {
		return 0.1 + smoothstep(900, 2600, height) * 0.6;
	}
}
