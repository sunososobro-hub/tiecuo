import {OpenedBuilding, RoomWall} from "./openBuilding";
import type {RoomShell} from "./roomShell";
import {ShutterHalf} from "./shutters";
import {ArcadeDepth, HouseCurb, HouseDepth, HouseDoorway, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// The ground floor of a townhouse made of parts. Its walls, floor and ceiling are in the model already (HouseModels.ts),
// so this only says where they are, to walk in and to furnish

const CeilingHeight = 3.25;
/** As in HouseModels.ts */
const FoundationDepth = 4;
const FrontStep = 0.12;
/** Walls inside the room. Meters from the middle of the front */
const [RoomSide, RoomFront, RoomBack] = [2.15, -ArcadeDepth - 0.2, -HouseDepth + 0.12];

/** What the model of the room (`ground_floor/room.glb`) has on its floor: the stairs, a table with stools and boxes, and shelves. x, z of two corners */
const Fixed = [[-RoomSide, -10.52, -1.26, -6.87], [1.02, -8.6, RoomSide, -6.32], [1.8, -10.36, RoomSide, -9.14]];

const rectangleOf = ([x0, z0, x1, z1]: number[]): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

type Place = (x: number, z: number) => [number, number];

/** From meters in the house, front at z = 0 and running towards -z, to the coordinates of its tile */
const placeIn = (x: number, z: number, scale: number, rotation: number): Place => {
	const fx = Math.sin(rotation) * scale;
	const fz = Math.cos(rotation) * scale;

	return (localX, localZ) => [x + fz * localX + fx * localZ, z - fx * localX + fz * localZ];
};

/** Lines that stop a person on the ground floor: outside walls, inside walls, and the wide opening between them. The door is in doors.ts */
export function getPartHouseWalls(x: number, z: number, scale: number, rotation: number): number[][] {
	const place = placeIn(x, z, scale, rotation);
	const half = HouseWidth / 2;
	const [left, right] = [-ShutterHalf, ShutterHalf];
	const lines = [
		[-half, -ArcadeDepth, left, -ArcadeDepth], [right, -ArcadeDepth, half, -ArcadeDepth],
		[half, -ArcadeDepth, half, -HouseDepth], [half, -HouseDepth, -half, -HouseDepth], [-half, -HouseDepth, -half, -ArcadeDepth],
		[-RoomSide, RoomFront, left, RoomFront], [right, RoomFront, RoomSide, RoomFront],
		[RoomSide, RoomFront, RoomSide, RoomBack], [RoomSide, RoomBack, -RoomSide, RoomBack], [-RoomSide, RoomBack, -RoomSide, RoomFront],
		[left, -ArcadeDepth, left, RoomFront], [right, -ArcadeDepth, right, RoomFront],
		...Fixed.flatMap(box => rectangleOf(box).map((corner, i, all) => [...corner, ...all[(i + 1) % 4]]))
	];

	return lines.map(([ax, az, bx, bz]) => [...place(ax, az), ...place(bx, bz)]);
}

/** Lines that stop a person while the shutter is down: the shutter from both sides, around its small door if it has one */
export function getShutterWalls(x: number, z: number, scale: number, rotation: number, hasDoor: boolean): number[][] {
	const place = placeIn(x, z, scale, rotation);
	const {left, right} = HouseDoorway;
	const lines = [-ArcadeDepth, RoomFront].flatMap(depth => (hasDoor ?
		[[-ShutterHalf, depth, left, depth], [right, depth, ShutterHalf, depth]] :
		[[-ShutterHalf, depth, ShutterHalf, depth]]
	));

	if (hasDoor) {
		lines.push([left, -ArcadeDepth, left, RoomFront], [right, -ArcadeDepth, right, RoomFront]);
	}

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
		taken: Fixed.map(box => rectangleOf(box).map(([cx, cz]) => place(cx, cz))),
		// Behind the shutter one walks in
		avoided: [rectangleOf([-ShutterHalf, RoomFront - 0.8, ShutterHalf, RoomFront]).map(([cx, cz]) => place(cx, cz))],
		vertices: [],
		floor: [[corners[0], corners[1], corners[2]], [corners[0], corners[2], corners[3]]],
		// On a slope the floor is high above the lower ground, and there is nothing below it to walk in
		floorReach: FoundationDepth * scale,
		floorHeight: y + HouseCurb * scale,
		ceilingHeight: y + CeilingHeight * scale,
		door: {x: doorX, z: doorZ, inX: -frontX, inZ: -frontZ}
	};
}

/** The holes of the model of the room, x from and to, bottom and top: its back door and back window */
const BackHoles: [number, number, number, number][] = [[-1.95, -1.05, 0.15, 2.2], [0.5, 1.7, 1, 2.4]];
/** The stairs go up through the ceiling here: x from and to, z from and to */
const StairHole = [-RoomSide, -1.3, -10.52, -8.8];
/** The room is lined this far inside the walls of the model, less than what hangs on them stands out */
const Lining = 0.005;

/** What is seen inside, over the plain walls, floor and ceiling of the model */
export function getPartHouseShell(x: number, y: number, z: number, scale: number, rotation: number, seed: number): RoomShell {
	const place = placeIn(x, z, scale, rotation);
	const [side, front, back] = [RoomSide - Lining, RoomFront - Lining, RoomBack + Lining];
	const corners = [place(-side, front), place(side, front), place(side, back), place(-side, back)];
	const [frontX, frontZ] = [Math.sin(rotation), Math.cos(rotation)];
	const [rightX, rightZ] = [frontZ, -frontX];
	const inward = [[-frontX, -frontZ], [-rightX, -rightZ], [frontX, frontZ], [rightX, rightZ]];
	const walls = corners.map(([ax, az], i) => {
		const [bx, bz] = corners[(i + 1) % 4];

		return {ax, az, bx, bz, inX: inward[i][0], inZ: inward[i][1]};
	});
	const rectangle = (x0: number, x1: number, z0: number, z1: number): number[][][] => {
		const [a, b, c, d] = [place(x0, z0), place(x1, z0), place(x1, z1), place(x0, z1)];

		return [[a, b, c], [a, c, d]];
	};
	const [holeLeft, holeRight, holeBack, holeFront] = StairHole;
	const openings: RoomShell['openings'] = [
		// the shutter fills this one from behind; the front wall runs from left to right
		{wall: 0, from: (side - 1.85) * scale, to: (side + 1.85) * scale, bottom: y, top: y + 2.9 * scale, kind: 'gap'},
		// the back wall from right to left
		...BackHoles.map(([x0, x1, bottom, top]) => ({
			wall: 2, from: (side - x1) * scale, to: (side - x0) * scale,
			bottom: y + bottom * scale, top: y + top * scale, kind: 'gap' as const
		}))
	];

	return {
		walls, openings, seed,
		floor: rectangle(-side, side, back, front),
		ceiling: [
			...rectangle(-side, side, back, holeBack),
			...rectangle(holeRight, side, holeBack, holeFront),
			...rectangle(-side, side, holeFront, front)
		],
		floorHeight: y + (HouseCurb + 0.008) * scale,
		ceilingHeight: y + (CeilingHeight - 0.008) * scale,
		unit: scale,
		hasLamps: false
	};
}

/** From the step at the front of the arcade to the back wall */
export function getStandingFloor(x: number, z: number, scale: number, rotation: number): number[][][] {
	const place = placeIn(x, z, scale, rotation);
	const half = HouseWidth / 2;
	const [a, b, c, d] = [place(-half, FrontStep), place(half, FrontStep), place(half, -HouseDepth), place(-half, -HouseDepth)];

	return [[a, b, c], [a, c, d]];
}
