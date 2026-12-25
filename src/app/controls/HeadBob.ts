import MathUtils from "~/lib/math/MathUtils";

// How the eyes go up and down with the steps of the walking person

/** Meters covered by one rise and fall, and how high it goes from the middle: walking and running */
const WalkStride = 1.5;
const RunStride = 2.25;
const WalkHeight = 0.035;
const RunHeight = 0.07;
/** How fast the bobbing grows when setting off and dies down when stopping */
const Fade = 8;
/** Where in the rise and fall the eyes are lowest: the foot comes down there */
const LowPoint = Math.PI * 1.5;

export default class HeadBob {
	private phase: number = 0;
	private height: number = 0;
	/** A foot came down in the last update */
	public isFootfall: boolean = false;

	/** Takes the meters really moved in this frame, so there are no steps against a wall. Returns the eye offset */
	public update(moved: number, deltaTime: number, walkSpeed: number, runSpeed: number): number {
		this.isFootfall = false;

		if (deltaTime <= 0) {
			return this.height * Math.sin(this.phase);
		}

		const speed = moved / deltaTime;
		const run = MathUtils.clamp((speed - walkSpeed) / (runSpeed - walkSpeed), 0, 1);
		const target = Math.min(speed / walkSpeed, 1) * MathUtils.lerp(WalkHeight, RunHeight, run);

		this.height = MathUtils.lerp(this.height, target, 1 - Math.exp(-Fade * deltaTime));
		const phase = this.phase + moved / MathUtils.lerp(WalkStride, RunStride, run) * Math.PI * 2;
		const getSteps = (x: number): number => Math.floor((x - LowPoint) / (Math.PI * 2));
		this.isFootfall = getSteps(phase) > getSteps(this.phase);
		this.phase = phase % (Math.PI * 2);

		return this.height * Math.sin(this.phase);
	}

	public reset(): void {
		this.phase = 0;
		this.height = 0;
		this.isFootfall = false;
	}
}
