import {getIslandFloor} from "~/app/terrain/islandLand";
import MathUtils from "~/lib/math/MathUtils";
import {SeaDepth, SeaMap} from "~/lib/scenery/sea";
import {SnorkelConfig} from "~/lib/scenery/snorkel";

// The bottom of the sea, wherever one snorkels (#1208). Around the island its own heights have it (#1032); elsewhere the
// map draws the sea as flat ground, and the depth goes by the shore (lib/scenery/sea.ts). Map units in, meters out

export interface SeaTiles {
	isWet(x: number, z: number): boolean;
	isSea(x: number, z: number): boolean | null;
}

export default class SeaFloor {
	private readonly depth: SeaDepth;

	public constructor(private readonly tiles: SeaTiles, getLand: SeaMap['getLand']) {
		this.depth = new SeaDepth({isSea: (x, z): boolean | null => tiles.isSea(x, z), getLand}, SnorkelConfig.sea.profile);
	}

	/** Before the bottom is asked for, with where the person is */
	public follow(x: number, z: number): void {
		if (getIslandFloor(x, z) === null) {
			const {lat} = MathUtils.meters2degrees(x, z);

			this.depth.follow(x, z, MathUtils.getMercatorScaleFactor(lat), performance.now());
		}
	}

	/** Below 0 where there is sea; null where there is none */
	public get(x: number, z: number): number | null {
		const island = getIslandFloor(x, z);

		if (island !== null) {
			return island < 0 ? island : null;
		}

		return this.tiles.isSea(x, z) ? -this.depth.depthAt(x, z) : null;
	}

	/** Dry land, where walking has its say; a river beside the sea is neither */
	public isLand(x: number, z: number): boolean {
		const island = getIslandFloor(x, z);

		return island !== null ? island >= 0 : !this.tiles.isWet(x, z);
	}
}
