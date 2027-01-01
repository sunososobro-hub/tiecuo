import Object3D from "~/lib/core/Object3D";

/** A square of the ground around the camera: where it lies and how large it is. `three/GroundHeights.ts` has its heights */
export default class TerrainRing extends Object3D {
	public constructor(public readonly segmentCount: number, public readonly size: number) {
		super();
	}
}
