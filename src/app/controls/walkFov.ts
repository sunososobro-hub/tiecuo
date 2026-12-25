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
