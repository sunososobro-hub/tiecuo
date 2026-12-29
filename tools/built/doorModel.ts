import {HouseBuilder} from "~/app/objects/models/HouseModels";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {DoorHeight, DoorWidth} from "~/app/world/interiors/openBuilding";
import type {DoorKind} from "~/app/world/interiors/doors";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import {HouseDoorway} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

const Wood = 0x7A5638;
const Panel = 0x6A4930;
const Steel = 0xC9CFD1;
const Thickness = 0.025;
/** Between the leaf and the floor, and between the leaf and the lintel */
const Crack = 0.02;
/** The floor of an opened building lies this much above the height its doorway is measured from */
const MapFloorLift = 0.06;

const Sizes: Record<DoorKind, [number, number]> = {
	part: [HouseDoorway.right - HouseDoorway.left, HouseDoorway.top],
	map: [DoorWidth, DoorHeight - MapFloorLift]
};

/** One leaf from its hinge along +x, the same from both sides */
export default function buildDoorModel(kind: DoorKind): ModelSourceBuffers {
	const builder = new HouseBuilder(null);
	const [width, height] = Sizes[kind];
	const top = height - Crack;
	const knob = width - 0.09;

	builder.addBox([0, Crack, -Thickness], [width, top, Thickness], Wood, 1, '');

	for (const [bottom, end] of [[0.2, 0.85], [1.15, top - 0.18]]) {
		builder.addBox([0.16, bottom, -Thickness - 0.012], [width - 0.16, end, Thickness + 0.012], Panel, 1, '');
	}

	builder.addBox([knob - 0.03, 0.93, -Thickness - 0.01], [knob + 0.03, 1.09, Thickness + 0.01], Steel, 0.8, '');
	builder.addBox([knob - 0.03, 0.98, -Thickness - 0.07], [knob + 0.03, 1.04, Thickness + 0.07], Steel, 1, '');

	return builder.build(new AABB3D(new Vec3(-width, 0, -width), new Vec3(width, height, width)));
}
