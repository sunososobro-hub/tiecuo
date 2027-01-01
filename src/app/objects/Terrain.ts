import Object3D from "~/lib/core/Object3D";
import TerrainRing from "./TerrainRing";
import Config from "../Config";

export default class Terrain extends Object3D {
	public override children: TerrainRing[];

	public constructor() {
		super();

		for (let i = 0; i < Config.TerrainRingCount; i++) {
			this.add(new TerrainRing(Config.TerrainRingSegmentCount, Config.TerrainRingSize * (2 ** i)));
		}
	}
}