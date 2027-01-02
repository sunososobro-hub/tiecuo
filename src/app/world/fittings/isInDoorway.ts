import {DoorHeight, DoorWidth, FrameWidth, OpenedBuilding} from "~/app/world/interiors/openBuilding";
import {FittingKind, WindowSizes} from "~/lib/tile-processing/tile3d/fittings";
import {BalconySize, PipeRoom} from "~/lib/tile-processing/tile3d/wallAddons";
import {ShutterSize} from "~/lib/tile-processing/tile3d/wallShutters";

/** How wide, meters */
const Widths: Partial<Record<FittingKind, number>> = {balcony: BalconySize.half * 2, pipe: PipeRoom.right * 2, shutter: ShutterSize.half * 2};

/** Is the window, balcony, shutter or pipe where this door was cut into the wall (openBuilding.ts paints the painted one over, #943) */
export default function isInDoorway(
	window: {kind: FittingKind; x: number; y: number; z: number; wider: number}, {door, floorHeight}: Pick<OpenedBuilding, 'door' | 'floorHeight'>, scale: number
): boolean {
	const width = WindowSizes[window.kind.replace('Caged', '') as keyof typeof WindowSizes]?.[0] ?? Widths[window.kind];

	// Without its lowest storey the rest of a pipe would hang in the air
	if (!door || !width || window.kind !== 'pipe' && window.y > floorHeight + (DoorHeight + FrameWidth) * scale) {
		return false;
	}

	const [dx, dz] = [window.x - door.x, window.z - door.z];
	const along = Math.abs(dx * door.inZ - dz * door.inX);
	const off = Math.abs(dx * door.inX + dz * door.inZ);

	return off < 0.4 * scale && along < (DoorWidth / 2 + FrameWidth + width * window.wider / 2) * scale;
}
