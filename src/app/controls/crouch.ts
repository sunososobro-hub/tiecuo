// Holding C on the street: the eyes come down, and the walk gets slower

/** Height of the eyes in meters, standing and crouching */
export const StandingEyeHeight = 1.7;
export const CrouchEyeHeight = 1;
export const CrouchSpeed = 1.5;
/** How quickly the body goes down and up */
const Rate = 10;

export default function stepEyeHeight(current: number, isCrouching: boolean, deltaTime: number): number {
	const target = isCrouching ? CrouchEyeHeight : StandingEyeHeight;

	return target + (current - target) * Math.exp(-Rate * deltaTime);
}

/** How loud a crouched step is beside a standing one: sneaking is quiet */
export const CrouchStepLoudness = 0.35;
