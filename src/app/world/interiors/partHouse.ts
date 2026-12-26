import {OpenedBuilding, RoomWall} from "./openBuilding";
import {ArcadeDepth, HouseCurb, HouseDepth, HouseDoorway, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// The ground floor of a townhouse made of parts. Its walls, floor and ceiling are in the model already (HouseModels.ts),
// so this only says where they are, to walk in and to furnish

const CeilingHeight = 3.25;
/** As in HouseModels.ts */
const FoundationDepth = 4;
const FrontStep = 0.12;
/** Walls inside the room. Meters from the middle of the front */
const [RoomSide, RoomFront, RoomBack] = [2.15, -ArcadeDepth - 0.2, -HouseDepth + 0.12];

type Place = (x: number, z: number) => [number, number];

/** From meters in the house, front at z = 0 and running towards -z, to the coordinates of its tile */
const placeIn = (x: number, z: number, scale: number, rotation: number): Place => {
	const fx = Math.sin(rotation) * scale;
	const fz = Math.cos(rotation) * scale;

	return (localX, localZ) => [x + fz * localX + fx * localZ, z - fx * localX + fz * localZ];
};

/** Lines that stop a person on the ground floor: outside walls, inside walls, and the doorway between them. The door is in doors.ts */
export function getPartHouseWalls(x: number, z: number, scale: number, rotation: number): number[][] {
	const place = placeIn(x, z, scale, rotation);
	const half = HouseWidth / 2;
	const {left, right} = HouseDoorway;
	const lines = [
		[-half, -ArcadeDepth, left, -ArcadeDepth], [right, -ArcadeDepth, half, -ArcadeDepth],
		[half, -ArcadeDepth, half, -HouseDepth], [half, -HouseDepth, -half, -HouseDepth], [-half, -HouseDepth, -half, -ArcadeDepth],
		[-RoomSide, RoomFront, left, RoomFront], [right, RoomFront, RoomSide, RoomFront],
		[RoomSide, RoomFront, RoomSide, RoomBack], [RoomSide, RoomBack, -RoomSide, RoomBack], [-RoomSide, RoomBack, -RoomSide, RoomFront],
		[left, -ArcadeDepth, left, RoomFront], [right, -ArcadeDepth, right, RoomFront]
	];

	return lines.map(([ax, az, bx, bz]) => [...place(ax, az), ...place(bx, bz)]);
}

/** The corners of the whole house, its arcade too */
export function getPartHouseOutline(x: number, z: number, scale: number, rotation: number): number[][] {
	const place = placeIn(x, z, scale, rotation);
	const half = HouseWidth / 2;

	return [place(-half, 0), place(half, 0), place(half, -HouseDepth), place(-half, -HouseDepth)];
}

/** The room as furnish.ts wants it. */
export function getPartHouseRoom(x: number, y: number, z: number, scale: number, rotation: number): OpenedBuilding {
	const place = placeIn(x, z, scale, rotation);
	const half = HouseWidth / 2;
	const corners = [place(-half, -ArcadeDepth), place(half, -ArcadeDepth), place(half, -HouseDepth), place(-half, -HouseDepth)];
	const [frontX, frontZ] = [Math.sin(rotation), Math.cos(rotation)];
	const [rightX, rightZ] = [frontZ, -frontX];
	const inward = [[-frontX, -frontZ], [-rightX, -rightZ], [frontX, frontZ], [rightX, rightZ]];
	const walls: RoomWall[] = corners.map(([ax, az], i) => {
		const [bx, bz] = corners[(i + 1) % 4];

		return {ax, az, bx, bz, inX: inward[i][0], inZ: inward[i][1]};
	});
	const [doorX, doorZ] = place((HouseDoorway.left + HouseDoorway.right) / 2, -ArcadeDepth);

	return {
		walls,
		vertices: [],
		floor: [[corners[0], corners[1], corners[2]], [corners[0], corners[2], corners[3]]],
		// On a slope the floor is high above the lower ground, and there is nothing below it to walk in
		floorReach: FoundationDepth * scale,
		floorHeight: y + HouseCurb * scale,
		ceilingHeight: y + CeilingHeight * scale,
		door: {x: doorX, z: doorZ, inX: -frontX, inZ: -frontZ}
	};
}

/** From the step at the front of the arcade to the back wall */
export function getStandingFloor(x: number, z: number, scale: number, rotation: number): number[][][] {
	const place = placeIn(x, z, scale, rotation);
	const half = HouseWidth / 2;
	const [a, b, c, d] = [place(-half, FrontStep), place(half, FrontStep), place(half, -HouseDepth), place(-half, -HouseDepth)];

	return [[a, b, c], [a, c, d]];
}
