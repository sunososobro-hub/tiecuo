import Mat4 from "~/lib/math/Mat4";
import {ArmKind} from "~/lib/game/arms";
import {getAimSway} from "~/lib/game/aim";
import getHeldPose, {HeldPose} from "./heldWeapon";

// How the two hands hang in front of the eyes and swing with the steps: the numbers of `createHands` in src/street/people.js

/** Of the swing, per meter walked */
const SwingRate = 2.1;
/** The hands swing fully from this speed on, meters per second */
const FullSwingSpeed = 3;
/** Looking down by more than this brings the hands up, radians */
const RaisePitch = 0.25;
const MaxRaise = 0.5;
/** A blow is over in about 0.3 s: per second */
const PunchRate = 3.2;
/** Something new comes up from below in this many seconds, from this far down, metres */
const DrawSeconds = 0.3;
const DrawDepth = 0.3;
/** While the magazine is changed the gun is this much lower, metres */
const ReloadDepth = 0.09;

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
	private punch: number = 0;
	/** How far into the blow the right hand is, 0 at rest and 1 stretched out */
	public jab: number = 0;
	/** Both hands go up and out, as the dead grab: a fist alone is hardly seen at the bottom edge (#895) */
	private isLunge: boolean = false;

	private held: ArmKind = null;
	private sinceBlow: number = Infinity;
	/** Not drawn yet: however slow the device, its first moment is seen (the fire at a muzzle) */
	private isNewBlow: boolean = false;
	private sinceDrawn: number = Infinity;

	public throwPunch(isLunge: boolean = false): void {
		this.isLunge = isLunge;
		this.punch = 1;
		this.isNewBlow = true;
	}

	/** The magazine is being changed */
	public isReloading: boolean = false;
	/** How far the change has got, 0 to 1; null when there is none */
	public reload: number | null = null;
	/** 0 at the hip, 1 along the sights */
	public aim: number = 0;
	private lowered: number = 0;

	/** What the hands close around, null when they are empty */
	public hold(held: ArmKind | null): void {
		if (held !== this.held) {
			this.held = held;
			this.sinceDrawn = 0;
			this.sinceBlow = Infinity;
		}
	}

	/** The hands around what they hold, after `update`; null when they are empty */
	public getHeld(aspect: number): HeldPose | null {
		if (!this.held) {
			return null;
		}

		const size = this.swingSize * getAimSway(this.aim);
		const below = Math.max(0, 1 - this.sinceDrawn / DrawSeconds) ** 2 * DrawDepth + this.lowered * (this.held === 'smg' || this.held === 'mg3' ? 0 : ReloadDepth);

		return getHeldPose(this.held, this.sinceBlow, [
			Math.sin(this.swing / 2) * size * 0.012,
			Math.abs(Math.cos(this.swing)) * size * 0.012 - below + this.raise * 0.05 * (1 - this.aim),
			Math.sin(this.swing) * size * 0.012
		], aspect, this.aim, this.reload);
	}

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

		this.sinceBlow = this.isNewBlow ? 0 : this.sinceBlow + deltaTime;
		this.isNewBlow = false;
		this.sinceDrawn += deltaTime;
		this.lowered += ((this.isReloading ? 1 : 0) - this.lowered) * Math.min(1, deltaTime * 9);
		this.punch = Math.max(0, this.punch - deltaTime * PunchRate);
		this.jab = Math.sin(this.punch * Math.PI);

		return [1, -1].map(side => ({side, matrix: this.getMatrix(side, aspect)}));
	}

	public reset(): void {
		this.swing = 0;
		this.swingSize = 0;
		this.raise = 0;
		this.punch = 0;
		this.jab = 0;
		this.sinceBlow = Infinity;
	}

	private getMatrix(side: number, aspect: number): Mat4 {
		const {raise, swingSize} = this;
		const isUpright = aspect < 1;
		const width = isUpright ? Math.min(0.115, 0.19 * aspect) : 0.215;
		const swing = Math.sin(this.swing + (side > 0 ? 0 : Math.PI)) * swingSize;
		const x = side * (width * 1.2 - raise * (isUpright ? 0.02 : 0.08));
		const reach = this.isLunge ? this.jab : 0;
		const y = -0.31 + reach * 0.14 + raise * 0.13 + Math.abs(Math.cos(this.swing)) * swingSize * 0.012;
		const z = -0.52 + swing * 0.05 - raise * 0.02 - this.jab * (side > 0 || this.isLunge ? 0.2 : 0.08);

		let matrix = Mat4.translation(x, y, z);
		matrix = Mat4.xRotate(matrix, 0.32 + raise * 0.5 + swing * 0.1);
		matrix = Mat4.yRotate(matrix, side * (0.12 + raise * 0.1));

		return Mat4.zRotate(matrix, -side * (0.2 - raise * 0.1));
	}
}
