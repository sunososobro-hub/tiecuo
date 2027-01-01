import Object3D from "~/lib/core/Object3D";
import Vec3 from "~/lib/math/Vec3";
import AABB3D from "~/lib/math/AABB3D";

/** What the renderer draws something for. It keeps its own copies (`three/ThreeRenderSystem.ts`) */
export default abstract class RenderableObject3D extends Object3D {
	public boundingBox: AABB3D;

	public setBoundingBox(min: Vec3, max: Vec3): void {
		this.boundingBox = new AABB3D(min, max);
	}
}
