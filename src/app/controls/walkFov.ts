import MathUtils from "~/lib/math/MathUtils";

// The setting is the vertical field of view. On a phone held upright that leaves a slit to see the street
// through (40 degrees high is about 19 wide), so the walking person sees more

/** The least width of the view on the street, and how tall it may get for that, in degrees */
const MinHorizontalFov = 45;
const MaxVerticalFov = 75;

export default function getWalkFov(fov: number, aspect: number): number {
	const needed = MathUtils.toDeg(2 * Math.atan(Math.tan(MathUtils.toRad(MinHorizontalFov) / 2) / aspect));

	return Math.max(fov, Math.min(needed, MaxVerticalFov));
}

/** How much wider the view gets at a full run, in degrees: running is then felt, not only heard */
const RunExtraFov = 6;

/** Takes the speed really moved, so running into a wall changes nothing. In tenths, so that walking stays exact */
export function getRunFov(speed: number, walkSpeed: number, runSpeed: number): number {
	const run = MathUtils.clamp((speed - walkSpeed) / (runSpeed - walkSpeed), 0, 1);

	return Math.round(run * RunExtraFov * 10) / 10;
}

/** A swing pushes the view in a little instead of switching to the eyes (#377):
 *  degrees taken off the field of view at the moment of the blow */
export const FightPushFov = -4;
/** Seconds for that push to let go again */
const FightPushSeconds = 0.35;

/** One step of the fight push letting go: from FightPushFov back to 0, never past it */
export function stepFightFov(fightFov: number, deltaTime: number): number {
	return Math.min(0, fightFov - FightPushFov * deltaTime / FightPushSeconds);
}
