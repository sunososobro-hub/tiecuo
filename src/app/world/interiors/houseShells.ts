import {coverFloor, Flight, getCorners, House, isInRing, Point, RailHeight, Side, StairRun, StairWidth} from "./housePlan";
import type {Fitting, Panel, RoomShell} from "./roomShell";
import closeCorners from "./wallCorners";

// The rooms of a planned house (housePlan.ts) as three/roomMesh.ts draws them, with the stairs and rails that stand in them

/** As the models are made, meters */
const [StairModelRise, RailModelHeight] = [3.3, 0.95];
/** The rail stands on the steps, not over their end */
const RailInset = 0.04;
/** Above the floors of the models, which have strips of brass on them */
const FloorLift = 0.012;

function getFlightFittings({x, z, upX, upZ, openX, openZ, width, run, bottom, top}: Flight, unit: number): Fitting[] {
	// The model climbs along its -z
	const forward: [number, number] = [-upX, -upZ];
	const right: [number, number] = [forward[1], -forward[0]];
	const scale: Fitting['scale'] = [width / StairWidth, (top - bottom) / StairModelRise, run / StairRun];
	const off = width / 2 - RailInset * unit;

	return [
		{model: 'stairs', at: [x, bottom, z], right, forward, scale},
		{model: 'stairRail', at: [x + openX * off, bottom, z + openZ * off], right, forward, scale: [unit, scale[1], scale[2]]}
	];
}

/** From a to b, in pieces of about a meter, and a post at the end */
function getRail([ax, az]: Point, [bx, bz]: Point, y: number, unit: number): Fitting[] {
	const l = Math.hypot(bx - ax, bz - az);
	const right: [number, number] = [(bx - ax) / l, (bz - az) / l];
	const forward: [number, number] = [-right[1], right[0]];
	const count = Math.max(1, Math.round(l / unit));
	const height = RailHeight / RailModelHeight * unit;
	const pieces = Array.from({length: count}, (_, i): Fitting => {
		const s = l * (i + 0.5) / count;

		return {model: 'floorRail', at: [ax + right[0] * s, y, az + right[1] * s], right, forward, scale: [l / count, height, unit]};
	});

	return [...pieces, {model: 'railPost', at: [bx, y, bz], right, forward, scale: [unit, height, unit]}];
}

/** The hole in the floor: what is seen of the floor's thickness on its way up, and the rails around it */
function getHoleEdges({storeys, flights, unit}: House, level: number): {fittings: Fitting[]; panels: Panel[]} {
	const {hole, floorHeight} = storeys[level];
	const {ceilingHeight} = storeys[level - 1];
	const {openX, openZ, upX, upZ} = flights[level - 1];
	// The wall side of the foot, the wall side of the top, the open side of the top, the open side of the foot
	const [a, b, c, d] = hole;
	const out = ([x, z]: Point): Point => [x + openX * RailInset * unit, z + openZ * RailInset * unit];
	const panel = (p: Point, q: Point, normal: [number, number, number]): Panel => ({
		corners: [[p[0], ceilingHeight, p[1]], [q[0], ceilingHeight, q[1]], [q[0], floorHeight, q[1]], [p[0], floorHeight, p[1]]], normal
	});

	return {
		panels: [panel(d, c, [-openX, 0, -openZ]), panel(a, d, [upX, 0, upZ]), panel(b, c, [-upX, 0, -upZ]), panel(a, b, [openX, 0, openZ])],
		fittings: [
			...getRail(out(c), out(d), floorHeight, unit),
			// One goes on up over the foot, or it is fenced off
			...flights[level] ? [] : getRail(out(d), a, floorHeight, unit)
		]
	};
}

function getRoomShell(house: House, level: number, sides: Side[]): RoomShell {
	const {storeys, flights, unit, seed} = house;
	const {hole, floorHeight, ceilingHeight} = storeys[level];
	const ring = getCorners(sides);
	const above = storeys[level + 1]?.hole ?? null;
	const has = (corners: Point[] | null): boolean => corners !== null && isInRing(
		(corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2, ring
	);
	const {walls, openings} = closeCorners(
		sides.map(({ax, az, bx, bz, inX, inZ, inset}) => ({
			ax: ax + inX * inset, az: az + inZ * inset, bx: bx + inX * inset, bz: bz + inZ * inset, inX, inZ, inset
		})),
		sides.flatMap(({gaps, isPartition, inset}, wall) => gaps.map(gap => ({
			wall, ...gap, ...isPartition ? {depth: inset} : {}
		}))),
		unit
	);
	const shell: RoomShell = {
		walls,
		floor: coverFloor(ring, has(hole) ? hole : null),
		ceiling: coverFloor(ring, has(above) ? above : null),
		floorHeight: floorHeight + FloorLift * unit, ceilingHeight,
		openings,
		// One house is painted floor by floor
		seed: seed + level * 7919, unit, hasLamps: true, fittings: [], panels: []
	};

	if (has(above)) {
		shell.fittings.push(...getFlightFittings(flights[level], unit));
	}

	if (has(hole)) {
		const {fittings, panels} = getHoleEdges(house, level);

		shell.fittings.push(...fittings);
		shell.panels.push(...panels);
	}

	return shell;
}

export default function getStoreyShells(house: House, level: number): RoomShell[] {
	return house.storeys[level].rooms.map(sides => getRoomShell(house, level, sides));
}
