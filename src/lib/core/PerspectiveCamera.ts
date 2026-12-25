import Mat4 from "../math/Mat4";
import MathUtils from "../math/MathUtils";
import Camera from "./Camera";

export default class PerspectiveCamera extends Camera {
	public fov: number;
	public near: number;
	public far: number;
	public aspect: number;
	/** Sees at least this much, whatever fov is set to. 0 leaves fov alone */
	public minFov: number = 0;

	public constructor({fov, near, far, aspect}: {fov: number; near: number; far: number; aspect: number}) {
		super();

		this.fov = fov;
		this.near = near;
		this.far = far;
		this.aspect = aspect;

		this.updateProjectionMatrix();
	}

	public updateProjectionMatrix(): void {
		this.projectionMatrix = Mat4.perspective(
			MathUtils.toRad(this.effectiveFov),
			this.aspect,
			this.near,
			this.far
		);
		this.updateProjectionMatrixInverse();
	}

	/** The vertical field of view in degrees that is really drawn */
	public get effectiveFov(): number {
		return Math.max(this.fov, this.minFov) / this.zoomFactor;
	}

	public getFocalLength(sensorHeight: number): number {
		return this.projectionMatrix.values[5] * sensorHeight / 2;
	}
}
