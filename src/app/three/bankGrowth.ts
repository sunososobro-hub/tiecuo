import {groundNoise, smooth} from "~/app/three/grassLand";
import LandCover, {FarthestEdge, Land} from "~/app/three/landCover";
import getMapmoor from "~/lib/mapmoor";

/** Grass goes this far from the road, then thins out over the last part of it. Meters */
const Reach = 40;
/** In a wood the bank is only its sunny edge: what grows further in belongs to the wood (`forest.ts`, #250) */
export const WoodReach = 6;
/** Grass leans over the road from so far in */
const OverRoad = 0.35;
/** Concrete holds the bank as far from a road or house as this, see `getSteepGround` */
const ConcreteReach = 4.6;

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

	/** @param offset `patternOffset` of the view, as the shader adds it to places measured from the pivot */
	public setPattern(pivot: {x: number; y: number}, offset: {x: number; y: number}): void {
		this.pattern.x = pivot.x - offset.x;
		this.pattern.z = pivot.y - offset.y;
	}

	/** 0 to 1 */
	public getCover(x: number, z: number): number {
		const kind = this.land.getLand(x, z);
		const edge = this.land.getRoadDistance(x, z);

		if (kind === Land.Road) {
			return edge > -OverRoad ? 0.3 * this.getSteepShare(x, z) : 0;
		}

		if (!getMapmoor().mayStand('bankPlant', kind) || edge >= FarthestEdge) {
			return 0;
		}

		const reach = this.isWood(x, z) ? WoodReach : Reach;
		// The end is ragged, not a line along the road
		const ragged = edge + (groundNoise(x / 9, z / 9) - 0.5) * reach * 0.5;
		const cover = smooth(reach * 0.75, reach, ragged);

		if (cover >= 1) {
			return 0;
		}

		const steep = this.getSteepShare(x, z);

		return steep > 0 ? steep * (1 - cover) * (1 - this.getConcrete(x, z) * 0.97) : 0;
	}

	/** Level land and streets are someone else's (#223), the edge of a road as well as what lies beside it */
	private getSteepShare(x: number, z: number): number {
		return smooth(0.09, 0.2, this.land.getSteepness(x, z));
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

		return smooth(0.4, 0.8, smooth(0.45, 1.1, steepness)) * smooth(0.03, 0.2, usage);
	}

	/** 0 green to 1 straw. High up it is yellower */
	public getDryness(height: number): number {
		return 0.1 + smooth(900, 2600, height) * 0.6;
	}
}
