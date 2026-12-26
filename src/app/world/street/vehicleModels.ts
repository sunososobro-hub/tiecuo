// A bag, out of boxes. 自己寫 models：meshmoor 還沒有提袋，有了就換掉
import {HouseBuilder} from "~/app/objects/models/HouseModels";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const bounds = (): AABB3D => new AABB3D(new Vec3(-2.5, 0, -2.5), new Vec3(2.5, 2.2, 2.5));

/** A full plastic bag hanging from a hand: the bottom at knee height */
export function buildBagModel(): ModelSourceBuffers {
	const builder = new HouseBuilder(null);

	builder.addBox([-0.09, 0.36, -0.17], [0.09, 0.68, 0.17], 0xE8D9C0, 1, '');
	builder.addBox([-0.015, 0.68, -0.08], [0.015, 0.8, -0.05], 0xB84A3A, 1, '');
	builder.addBox([-0.015, 0.68, 0.05], [0.015, 0.8, 0.08], 0xB84A3A, 1, '');

	return builder.build(bounds());
}
