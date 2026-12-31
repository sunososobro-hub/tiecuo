// The walls and the furniture, as `lib/game/landing.ts` asks for them (#855)
import type WalkCollision from "~/app/controls/WalkCollision";
import type {LandingGround} from "../../../lib/game/windowLanding";

/** As the walking person's (FreeControlsNavigator), metres */
const BodyRadius = 0.4;
/** Under a shut door and a railing, over a chair or a suitcase, metres */
const Waist = 0.9;

/** @param isFloor one has to stand on a floor of a house there, at these feet */
export default function createLandingGround(
	collision: WalkCollision, feet: number, scale: number, isFloor: boolean = false
): LandingGround {
	const radius = BodyRadius * scale;
	const y = feet + Waist * scale;

	return {
		isFree: (x, z): boolean => {
			const pushed = collision.push(x, z, feet, radius);
			const floor = isFloor ? collision.getFloorHeight(x, z, feet) : null;

			return Math.hypot(pushed.x - x, pushed.z - z) < 0.01 * scale &&
				(isFloor ? floor !== null && Math.abs(floor - feet) < 0.3 * scale : !collision.isDeep(x, z));
		},
		isClear: (a, b): boolean => collision.isClear({x: a.x, y, z: a.z}, {x: b.x, y, z: b.z}),
		isSameRoom: (a, b): boolean => collision.isClear({x: a.x, y, z: a.z}, {x: b.x, y, z: b.z}, true),
		step: (from, x, z) => collision.pushOnFoot(from, x, z, feet, radius)
	};
}
