import MathUtils from "~/lib/math/MathUtils";

// Nothing nearer than the near plane is drawn. Its corners must stay closer to the eyes than a wall can get,
// or a wide or zoomed out view looks into the house from the side

/** As far as it is put, in meters: farther draws distant things more steadily */
const MaxNearPlane = 0.3;
/** The corners stop a little short of the wall */
const Margin = 0.99;

export default function getWalkNearPlane(fov: number, aspect: number, bodyRadius: number): number {
	const tan = Math.tan(MathUtils.toRad(fov) / 2);

	// From the eyes to a corner is this many times the distance to the plane
	return Math.min(MaxNearPlane, bodyRadius * Margin / Math.hypot(1, tan, tan * aspect));
}
