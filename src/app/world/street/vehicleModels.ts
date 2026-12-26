// A small car and somebody on a scooter, out of boxes. 自己寫 models：meshmoor 的車款這裡拿不到（沒打包、R2 連不到），有了就換掉
import {HouseBuilder} from "~/app/objects/models/HouseModels";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const Paints = [0xE4E4E0, 0x2B2E33, 0x8E9499, 0x9C2A22, 0x2E4C7A];
const Glass = 0x33424E;
const Tyre = 0x141414;
const Lamp = 0xF2E7B0;
const Tail = 0xC0201A;

const bounds = (): AABB3D => new AABB3D(new Vec3(-2.5, 0, -2.5), new Vec3(2.5, 2.2, 2.5));

/** Nose to +z, 4.2 m long, wheels on the ground */
export function buildCarModel(color: number): ModelSourceBuffers {
	const builder = new HouseBuilder(null);
	const paint = Paints[color];

	builder.addBox([-0.85, 0.3, -2.1], [0.85, 0.9, 2.1], paint, 1, '');
	// the cabin in paint with the windows set on it: mostly glass reads as a dark load on a truck from afar
	builder.addBox([-0.78, 0.9, -1.7], [0.78, 1.45, 0.7], paint, 1, '');

	for (const z of [[-1.5, -0.6], [-0.45, 0.55]]) {
		builder.addBox([-0.8, 1.0, z[0]], [0.8, 1.34, z[1]], Glass, 1, '');
	}

	builder.addBox([-0.68, 0.98, -1.72], [0.68, 1.35, 0.72], Glass, 1, '');

	for (const x of [-0.89, 0.67]) {
		for (const z of [-1.55, 0.95]) {
			builder.addBox([x, 0, z], [x + 0.22, 0.62, z + 0.62], Tyre, 1, '');
		}
	}

	for (const x of [-0.7, 0.4]) {
		builder.addBox([x, 0.6, 2.09], [x + 0.3, 0.76, 2.13], Lamp, 1, '');
		builder.addBox([x, 0.62, -2.13], [x + 0.3, 0.78, -2.09], Tail, 1, '');
	}

	return builder.build(bounds());
}

/** Who sits on a moving scooter: the scooter itself is the model of the library */
export function buildRiderModel(): ModelSourceBuffers {
	const builder = new HouseBuilder(null);

	builder.addBox([-0.17, 0.72, -0.35], [0.17, 0.9, 0.2], 0x2C3644, 1, '');
	builder.addBox([-0.17, 0.35, 0.08], [0.17, 0.8, 0.24], 0x2C3644, 1, '');
	builder.addBox([-0.2, 0.88, -0.32], [0.2, 1.42, -0.06], 0x5A6470, 1, '');
	builder.addBox([-0.24, 1.15, -0.1], [0.24, 1.28, 0.3], 0x5A6470, 1, '');
	builder.addBox([-0.15, 1.42, -0.33], [0.15, 1.72, -0.02], 0xD8D6D0, 1, '');

	return builder.build(bounds());
}

/** A full plastic bag hanging from a hand: the bottom at knee height */
export function buildBagModel(): ModelSourceBuffers {
	const builder = new HouseBuilder(null);

	builder.addBox([-0.09, 0.36, -0.17], [0.09, 0.68, 0.17], 0xE8D9C0, 1, '');
	builder.addBox([-0.015, 0.68, -0.08], [0.015, 0.8, -0.05], 0xB84A3A, 1, '');
	builder.addBox([-0.015, 0.68, 0.05], [0.015, 0.8, 0.08], 0xB84A3A, 1, '');

	return builder.build(bounds());
}
