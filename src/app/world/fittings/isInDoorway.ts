import {DoorHeight, DoorWidth, FrameWidth, OpenedBuilding} from "~/app/world/interiors/openBuilding";
import {FittingKind, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";

/** Is the window where this door was cut into the wall (openBuilding.ts paints the painted one over, #943) */
export default function isInDoorway(
	window: {kind: FittingKind; x: number; y: number; z: number; wider: number}, {door, floorHeight}: Pick<OpenedBuilding, 'door' | 'floorHeight'>, scale: number
): boolean {
	const size = WindowSizes[window.kind.replace('Caged', '') as keyof typeof WindowSizes];

	if (!door || !size || window.y > floorHeight + (DoorHeight + FrameWidth) * scale) {
		return false;
	}

	const [dx, dz] = [window.x - door.x, window.z - door.z];
	const along = Math.abs(dx * door.inZ - dz * door.inX);
	const off = Math.abs(dx * door.inX + dz * door.inZ);

	return off < 0.4 * scale && along < (DoorWidth / 2 + FrameWidth + size[0] * window.wider / 2) * scale;
}
