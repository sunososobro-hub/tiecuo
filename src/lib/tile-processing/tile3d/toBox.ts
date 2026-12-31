import type {Box} from "../../../../mapmoor/roads";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

/** The boxes of mapmoor are plain objects, null for one with nothing in it */
export default (box: Box | null): AABB3D => box ?
	new AABB3D(new Vec3(box.min.x, box.min.y, box.min.z), new Vec3(box.max.x, box.max.y, box.max.z)) : new AABB3D();
