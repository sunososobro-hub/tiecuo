import MathUtils from "~/lib/math/MathUtils";

// The eyes of a standing person rise and fall with the breathing: hardly at rest, hard after a run

/** Breaths per second, and how far the eyes go from the middle in meters: rested and out of breath */
const RestRate = 0.25;
const TiredRate = 0.8;
const RestHeight = 0.006;
const TiredHeight = 0.022;
/** Seconds of running to be fully out of breath, and of not running to be rested again */
const TireTime = 6;
const RecoverTime = 10;

export default class Breath {
	private phase: number = 0;
	/** 0 is rested, 1 is out of breath */
	private exertion: number = 0;

	/** Takes the meters really moved in this frame. Returns the eye offset */
	public update(moved: number, deltaTime: number, walkSpeed: number, runSpeed: number): number {
		if (deltaTime <= 0) {
			return 0;
		}

		const speed = moved / deltaTime;
		const run = MathUtils.clamp((speed - walkSpeed) / (runSpeed - walkSpeed), 0, 1);
		const change = run > 0 ? run * deltaTime / TireTime : -deltaTime / RecoverTime;
		this.exertion = MathUtils.clamp(this.exertion + change, 0, 1);

		const rate = MathUtils.lerp(RestRate, TiredRate, this.exertion);
		this.phase = (this.phase + rate * deltaTime * Math.PI * 2) % (Math.PI * 2);
		// The steps hide the breathing while moving
		const still = 1 - MathUtils.clamp(speed / walkSpeed, 0, 1);

		return MathUtils.lerp(RestHeight, TiredHeight, this.exertion) * still * Math.sin(this.phase);
	}

	public reset(): void {
		this.phase = 0;
		this.exertion = 0;
	}
}
