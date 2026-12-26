import Mat4 from "~/lib/math/Mat4";

// How the two hands hang in front of the eyes and swing with the steps: the numbers of `createHands` in src/street/people.js

/** Of the swing, per meter walked */
const SwingRate = 2.1;
/** The hands swing fully from this speed on, meters per second */
const FullSwingSpeed = 3;
/** Looking down by more than this brings the hands up, radians */
const RaisePitch = 0.25;
const MaxRaise = 0.5;

export interface Arm {
	/** Left is -1, right is 1 */
	side: number;
	/** From the hand to the eyes */
	matrix: Mat4;
}

export default class HandPose {
	private swing: number = 0;
	private swingSize: number = 0;
	private raise: number = 0;

	/**
	 * @param speed meters per second, really moved
	 * @param pitch radians, positive is down
	 * @param aspect width of the screen by its height: on an upright phone both hands have to fit into the slit
	 */
	public update(deltaTime: number, speed: number, pitch: number, aspect: number): Arm[] {
		this.swing = (this.swing + speed * deltaTime * SwingRate) % (Math.PI * 200);
		this.swingSize += (Math.min(1, speed / FullSwingSpeed) - this.swingSize) * Math.min(1, deltaTime * 8);
		const raiseTarget = Math.max(0, Math.min(MaxRaise, pitch - RaisePitch));
		this.raise += (raiseTarget - this.raise) * Math.min(1, deltaTime * 7);

		return [1, -1].map(side => ({side, matrix: this.getMatrix(side, aspect)}));
	}

	public reset(): void {
		this.swing = 0;
		this.swingSize = 0;
		this.raise = 0;
	}

	private getMatrix(side: number, aspect: number): Mat4 {
		const {raise, swingSize} = this;
		const isUpright = aspect < 1;
		const width = isUpright ? Math.min(0.115, 0.19 * aspect) : 0.215;
		const swing = Math.sin(this.swing + (side > 0 ? 0 : Math.PI)) * swingSize;
		const x = side * (width * 1.2 - raise * (isUpright ? 0.02 : 0.08));
		const y = -0.31 + raise * 0.13 + Math.abs(Math.cos(this.swing)) * swingSize * 0.012;
		const z = -0.52 + swing * 0.05 - raise * 0.02;

		let matrix = Mat4.translation(x, y, z);
		matrix = Mat4.xRotate(matrix, 0.32 + raise * 0.5 + swing * 0.1);
		matrix = Mat4.yRotate(matrix, side * (0.12 + raise * 0.1));

		return Mat4.zRotate(matrix, -side * (0.2 - raise * 0.1));
	}
}
