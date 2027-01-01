// The same random numbers as the furniture and the sample street
import {createRandom} from "../../../street/interior";
import {getHomeType} from "~/lib/game/households";
import {countFlatRooms} from "./roomPlan";
import {
	crossRoom, divide, divideFloor, DoorClearance, Flat, FlatAttempts, Flight, FloorShape, Gap, getCorners, getEntrance, getSignedArea,
	getStairHole, getStrip, House, HouseRequest, InnerDoorHeight, InnerDoorWidth, isBesideFlight, isFree, isInRing, JambWidth,
	Landing, lengthOf, Lift, overlaps, Partition, PartitionThickness, Point, Side, SideRoom, StairRun, StairWidth, Storey
} from "./housePlan";

// The floors of a block of flats (#1189): the front door leads into a hall with the stairs, from there a corridor goes
// along the house with the flats on both sides, or on one side of a house that is not deep enough. The stairs and the
// corridor are in the same place on every floor. What is inside a flat is cut like a home (housePlan.ts).
// Pure rules over the outlines, as in housePlan.ts. Where nothing fits there is no plan, and the house keeps that one

/** Storeys and square meters of the ground floor: a smaller one is a house or stays what it was, a larger one is no house of flats */
const LeastStoreys = 3;
const MostArea = 1500;
/** Meters, in the units of the house like everything that follows: between the walls of a corridor with flats on both sides */
const CorridorWidth = 1.6;
/** And of one along the front, where the front door stands open into it */
const WideCorridor = 2.5;
/** Across the stairs and the way beside them, a little wider than it has to be, and across the shaft of the lift */
const [StairsWidth, ShaftWidth] = [StairWidth + Landing + 0.35 + 2 * PartitionThickness, 1.6];
/** From the corridor to the far wall, with the landing that one turns on and that wall */
const StairsDepth = StairRun + Landing + 0.25;
/** What is left behind the stairs is a store room from this depth on */
const LeastStore = 2.4;
const StoreAt = StairRun + Landing + 0.5;
/** A flat is no narrower and no less deep than this */
const [LeastWidth, LeastDepth] = [3.6, 4.2];
/** Square meters: as large as a flat is wanted, and the least */
const [WantedFlat, LeastFlat] = [72, 15];
/** Deeper than this a flat would be a tunnel */
const MostDepth = 16;
/** Of the hall behind a front door */
const LobbyWidth = 3.2;
/** A wall between two flats may step aside this far for a window */
const Slack = 0.9;
const Nudge = 0.15;
/** Places for the stairs, from the best one on */
const CoreShifts = [0, 1, -1, 2, -2, 3, -3, 4.5, -4.5, 6, -6, 8, -8];
const BandShifts = [0, 0.3, -0.3, 0.6];
/** With so many storeys there is a lift */
const LiftStoreys = 6;
/** So many places that will do are compared where some part of the house is cut off from the hall */
const Compared = 40;
const Half = PartitionThickness / 2;

/** Is this a house of flats, by the book of households and by its size? */
export const isBlock = (storeys: number, groundArea: number, noHome: boolean = false): boolean => (
	storeys >= LeastStoreys && groundArea <= MostArea &&
	['apartment', 'highrise'].includes(getHomeType({id: 0, area: groundArea, levels: storeys, noHome}))
);

/** The way a block lies: u along its corridor, v across it, away from the front door where that is in a long side */
interface Frame {
	u: Point;
	v: Point;
}

/** Where things are in the frame, the same on every floor */
interface Core {
	frame: Frame;
	/** The corridor, v. Without `from` it lies along the wall */
	from: number | null;
	to: number;
	/** The stairs and the shaft beside them, u */
	stairs: [number, number];
	shaft: [number, number];
	/** Which end of its cell the wall is that the flight goes up along */
	isMirrored: boolean;
	/** The front door is at the low end of u, not in a long side */
	isAtEnd: boolean;
}

interface Layout {
	hall: Side[];
	flats: Side[][];
	store: Side[] | null;
	shaft: Side[] | null;
}

const dot = (x: number, z: number, [nx, nz]: Point): number => x * nx + z * nz;

function getRange(sides: Side[], n: Point): [number, number] {
	const values = sides.map(({ax, az}) => dot(ax, az, n));

	return [Math.min(...values), Math.max(...values)];
}

const getMiddle = (sides: Side[], n: Point): number => {
	const [low, high] = getRange(sides, n);

	return (low + high) / 2;
};

/**
 * Cuts a room along p · n = c: the low part first. Null where that cuts through a doorway or a slanting wall, or in more than two
 * @param isStrict a window in the way is left out, it is only on the outside then as those along steps are. Otherwise that is null too
 */
function split(room: Side[], n: Point, c: number, unit: number, isStrict: boolean = true): [Side[], Side[]] | null {
	const cut = crossRoom(room, n[0], n[1], c);

	if (!cut) {
		return null;
	}

	const {a, b} = cut;
	const width = Math.hypot(b.x - a.x, b.z - a.z);
	const [dx, dz] = [(b.x - a.x) / width, (b.z - a.z) / width];
	const isHit = (i: number, {from, to}: Gap): boolean => [a, b].some(({side, s}) => (
		side === i && s > from - Half * 3 * unit && s < to + Half * 3 * unit
	));

	if ([a, b].some(({side}) => Math.abs(room[side].inX * dx + room[side].inZ * dz) < 0.9) ||
		room.some(({gaps}, i) => gaps.some(gap => isHit(i, gap) && (!isStrict || gap.kind === 'door')))) {
		return null;
	}

	const sides = room.map((side, i) => ({...side, gaps: side.gaps.filter(gap => !isHit(i, gap))}));
	const parts = divide(sides, cut, null, Half * unit);

	return getMiddle(parts[0], n) < getMiddle(parts[1], n) ? parts : [parts[1], parts[0]];
}

/** The same, near to `c` where a window is in the way */
function splitNear(sides: Side[], n: Point, c: number, unit: number, slack: number = Slack): [Side[], Side[]] | null {
	for (let off = 0; off <= slack + 1e-6; off += Nudge) {
		const parts = split(sides, n, c + off * unit, unit, false) ?? (off ? split(sides, n, c - off * unit, unit, false) : null);

		if (parts) {
			return parts;
		}
	}

	return split(sides, n, c, unit);
}

/** Two sides that lie on each other from both rooms: how far along the first one the second one starts and ends */
function getShared(s: Side, t: Side): [number, number] | null {
	if (!s.isPartition || !t.isPartition || s.inX * t.inX + s.inZ * t.inZ > -0.999) {
		return null;
	}

	const l = lengthOf(s);
	const [dx, dz] = [(s.bx - s.ax) / l, (s.bz - s.az) / l];

	if (Math.abs((t.ax - s.ax) * dz - (t.az - s.az) * dx) > 0.01) {
		return null;
	}

	const [from, to] = [(t.bx - s.ax) * dx + (t.bz - s.az) * dz, (t.ax - s.ax) * dx + (t.az - s.az) * dz];

	return to > 0.01 && from < l - 0.01 ? [from, to] : null;
}

/** Sides in one line become one, with what is in them */
function straighten(sides: Side[]): Side[] {
	const left = [...sides];

	for (let i = 0; i < left.length && left.length > 3;) {
		const k = (i + 1) % left.length;
		const [a, b] = [left[i], left[k]];

		if (a.isPartition === b.isPartition && Math.abs(a.inset - b.inset) < 1e-6 && a.inX * b.inX + a.inZ * b.inZ > 0.99999) {
			const l = lengthOf(a);

			left[i] = {...a, bx: b.bx, bz: b.bz, gaps: [...a.gaps, ...b.gaps.map(g => ({...g, from: g.from + l, to: g.to + l}))]};
			left.splice(k, 1);
			i = 0;
		} else {
			i++;
		}
	}

	return left;
}

/** Takes away the wall between two rooms. Null where neither of them has it whole */
function join(one: Side[], other: Side[]): Side[] | null {
	for (const [room, cell] of [[one, other], [other, one]]) {
		for (const [i, s] of room.entries()) {
			for (const [k, t] of cell.entries()) {
				const shared = getShared(s, t);

				if (!shared || shared[0] < -0.01 || shared[1] > lengthOf(s) + 0.01) {
					continue;
				}

				const rest = Array.from({length: cell.length - 1}, (_, n) => cell[(k + 1 + n) % cell.length]);
				const before = {...s, bx: t.bx, bz: t.bz, gaps: s.gaps.filter(g => g.to <= shared[0] + 0.01)};
				const after = {
					...s, ax: t.ax, az: t.az,
					gaps: s.gaps.filter(g => g.from >= shared[1] - 0.01).map(g => ({...g, from: g.from - shared[1], to: g.to - shared[1]}))
				};

				return straighten([...room.slice(0, i), before, ...rest, after, ...room.slice(i + 1)].filter(side => lengthOf(side) > 0.02));
			}
		}
	}

	return null;
}

/** The flight along the wall of its cell, its foot at the corridor */
function getFlight({frame: {u, v}, to, stairs: [low, high], isMirrored}: Core, unit: number, inset: number): Flight {
	const off = inset + (StairWidth / 2 + 0.005) * unit;
	const at = isMirrored ? high - off : low + off;
	const way = isMirrored ? -1 : 1;
	const foot = to + 0.02 * unit;

	return {
		x: u[0] * at + v[0] * foot, z: u[1] * at + v[1] * foot, upX: v[0], upZ: v[1], openX: u[0] * way, openZ: u[1] * way,
		width: StairWidth * unit, run: StairRun * unit, bottom: 0, top: 0
	};
}

/** Cuts a strip into flats of about the same width. Null if one of the walls finds no place */
function cutFlats(strip: Side[], {u, v}: Frame, unit: number, meter: number): Side[][] | null {
	const [low, high] = getRange(strip, u);
	const [front, back] = getRange(strip, v);
	const width = (high - low) / unit, depth = (back - front) / unit;
	const wanted = Math.max(LeastWidth + 0.5, WantedFlat * (meter / unit) ** 2 / depth);
	const count = Math.max(1, Math.min(Math.round(width / wanted), Math.floor(width / LeastWidth)));
	const flats: Side[][] = [];
	let left = strip;

	for (let i = 1; i < count; i++) {
		const parts = splitNear(left, u, low + (high - low) * i / count, unit, Math.min(Slack, width / count - LeastWidth));

		if (!parts) {
			return null;
		}

		flats.push(parts[0]);
		left = parts[1];
	}

	return [...flats, left];
}

/** One floor around the core, without doors yet. Null if it does not fit in here */
function layOut(sides: Side[], core: Core, unit: number, meter: number, door: HouseRequest['door'] | null): Layout | null {
	const {frame, from, to, stairs, shaft, isAtEnd} = core;
	const {u, v} = frame;
	const [low, high] = getRange(sides, u);
	const [front, back] = getRange(sides, v);
	const cell: [number, number] = [Math.min(stairs[0], shaft[0]), Math.max(stairs[1], shaft[1])];
	const least = LeastWidth * unit;
	const close = 0.05 * unit;
	const flats: Side[][] = [];
	const hasFront = from !== null && from - front >= LeastDepth * unit;
	/** What the way in takes of the front, u */
	const lobby: [number, number] | null = !door ? null : isAtEnd ? [low, low + LobbyWidth * unit] :
		[dot(door.x, door.z, u) - LobbyWidth / 2 * unit, dot(door.x, door.z, u) + LobbyWidth / 2 * unit];
	const isDoorInCorridor = lobby && isAtEnd && from !== null &&
		dot(door.x, door.z, v) > from + 0.7 * unit && dot(door.x, door.z, v) < to - 0.7 * unit;
	const needed = lobby && !isAtEnd ? [Math.min(cell[0], lobby[0]), Math.max(cell[1], lobby[1])] : cell;
	let middle = sides;
	let entry: Side[] | null = null;

	/** How much of an end of the house a flat over its whole depth takes: all of it, if the rest would be too narrow for another */
	const getEnd = (room: number, free: number): number | null => {
		const wanted = WantedFlat * meter ** 2 / (back - front);

		// across a deep house it would be a strip: there the corridor goes on to the outer wall
		if (room < close || wanted < LeastWidth * 1.2 * unit && hasFront) {
			return 0;
		}

		const width = Math.max(LeastWidth * unit, wanted);

		if (free < least - 1e-6) {
			return null;
		}

		return free - width < least ? free : width;
	};

	if (back - to > MostDepth * unit || from !== null && from - front > MostDepth * unit) {
		return null;
	}

	if (lobby && isAtEnd) {
		// beside the lobby there is room for the corridor and the flats along it only
		if (!isDoorInCorridor) {
			const parts = splitNear(middle, u, lobby[1], unit, 0.6);

			if (!parts) {
				return null;
			}

			[entry, middle] = parts;
		}
	} else {
		const end = getEnd(cell[0] - low, needed[0] - low);

		if (end === null) {
			return null;
		}

		if (end) {
			const parts = Math.abs(low + end - cell[0]) < close ? split(middle, u, cell[0], unit) : splitNear(middle, u, low + end, unit, 0.3);

			if (!parts) {
				return null;
			}

			flats.push(parts[0]);
			middle = parts[1];
		}
	}

	const end = getEnd(high - cell[1], high - needed[1]);

	if (end === null) {
		return null;
	}

	if (end) {
		const parts = Math.abs(high - end - cell[1]) < close ? split(middle, u, cell[1], unit) : splitNear(middle, u, high - end, unit, 0.3);

		if (!parts) {
			return null;
		}

		middle = parts[0];
		flats.push(parts[1]);
	}

	const [start, stop] = getRange(middle, u);
	const acrossBack = split(middle, v, to, unit);
	const acrossFront = acrossBack && hasFront ? splitNear(acrossBack[0], v, from, unit, 0.3) : null;

	if (!acrossBack || hasFront && !acrossFront) {
		return null;
	}

	let hall = acrossFront ? acrossFront[1] : acrossBack[0];
	let strip = acrossBack[1];
	const addFlats = (part: Side[]): boolean => {
		const cut = cutFlats(part, frame, unit, meter);

		flats.push(...cut ?? []);

		return !!cut;
	};

	// The side with the stairs
	if (cell[0] - start > close) {
		const parts = cell[0] - start >= least - 0.3 * unit ? split(strip, u, cell[0], unit) : null;

		if (!parts || !addFlats(parts[0])) {
			return null;
		}

		strip = parts[1];
	}

	if (stop - cell[1] > close) {
		const parts = stop - cell[1] >= least - 0.3 * unit ? split(strip, u, cell[1], unit) : null;

		if (!parts || !addFlats(parts[1])) {
			return null;
		}

		strip = parts[0];
	}

	const apart = split(strip, u, stairs[0] < shaft[0] ? stairs[1] : stairs[0], unit);

	if (!apart) {
		return null;
	}

	let [stairwell, lift] = stairs[0] < shaft[0] ? apart : [apart[1], apart[0]];
	let store: Side[] = null;

	if (back - to > (StoreAt + LeastStore) * unit) {
		const parts = splitNear(stairwell, v, to + StoreAt * unit, unit, 0.45);

		if (parts) {
			[stairwell, store] = parts;
		}
	}

	hall = join(hall, stairwell);

	// The side without them
	if (acrossFront && hall) {
		let rest = acrossFront[0];

		if (lobby && !isAtEnd) {
			const before = lobby[0] - start >= least;
			const after = stop - lobby[1] >= least;
			const parts = before ? splitNear(rest, u, lobby[0], unit, 0.45) : [null, rest];

			if (!parts || parts[0] && !addFlats(parts[0])) {
				return null;
			}

			rest = parts[1];

			const others = after ? splitNear(rest, u, lobby[1], unit, 0.45) : [rest, null];

			if (!others || others[1] && !addFlats(others[1])) {
				return null;
			}

			hall = join(hall, others[0]);
		} else if (!addFlats(rest)) {
			return null;
		}
	}

	if (entry && hall) {
		hall = join(hall, entry);
	}

	const large = (room: Side[]): boolean => Math.abs(getSignedArea(getCorners(room))) >= LeastFlat * meter ** 2;

	return hall && flats.every(large) ? {hall, flats: flats.map(straighten), store, shaft: lift} : null;
}

/** A place for a doorway between two rooms: how far along one of the sides of the first it starts */
interface DoorPlace {
	side: Side;
	facing: Side;
	from: number;
	middle: Point;
	/** To the nearer end of the wall */
	aside: number;
}

/** All places for a doorway. `taken`: what it may not open on */
function *findDoorPlaces(room: Side[], hall: Side[], unit: number, taken: Point[][]): Generator<DoorPlace> {
	const width = InnerDoorWidth * unit;
	const clear = DoorClearance * unit;
	const near = (Half + 0.005) * unit;

	for (const side of room) {
		for (const facing of hall) {
			const shared = getShared(side, facing);

			if (!shared) {
				continue;
			}

			const l = lengthOf(side);
			const [dx, dz] = [(side.bx - side.ax) / l, (side.bz - side.az) / l];
			const post = (Half + JambWidth) * unit;
			const at = (s: number, out: number): Point => [side.ax + dx * s + side.inX * out, side.az + dz * s + side.inZ * out];
			const [low, high] = [Math.max(0, shared[0]) + post, Math.min(l, shared[1]) - post - width];

			for (let s = low; s <= high + 1e-6; s += Math.max(0.2 * unit, 1e-3)) {
				const middle = at(s + width / 2, 0);
				const front = [at(s, -clear), at(s + width, -clear), at(s + width, clear), at(s, clear)];
				const inside = [at(s, near), at(s + width, near), front[2], front[3]];
				const outside = [front[0], front[1], at(s + width, -near), at(s, -near)];

				if (isFree(inside, room) && isFree(outside, hall) && !taken.some(o => overlaps(o, front))) {
					yield {side, facing, from: s, middle, aside: Math.min(s - low, high - s) / unit};
				}
			}
		}
	}
}

const canConnect = (...rooms: Parameters<typeof findDoorPlaces>): boolean => !findDoorPlaces(...rooms).next().done;

/** Puts a doorway between two rooms into the sides of both */
function connect(
	room: Side[], hall: Side[], bottom: number, top: number, unit: number, taken: Point[][], others: Point[], random: () => number
): {partition: Partition; middle: Point; inward: Point} | null {
	let best: DoorPlace | null = null;
	let least = Infinity;

	for (const place of findDoorPlaces(room, hall, unit, taken)) {
		// not right across from the door of a neighbor, and rather at an end of the wall, which leaves room along the rest
		const isAcross = others.some(([x, z]) => Math.hypot(x - place.middle[0], z - place.middle[1]) < 2.2 * unit);
		const score = (isAcross ? 10 : 0) + place.aside + random();

		if (score < least) {
			[best, least] = [place, score];
		}
	}

	if (!best) {
		return null;
	}

	const {side, facing, from, middle} = best;
	const width = InnerDoorWidth * unit;
	const gap = {from, to: from + width, bottom, top, kind: 'door' as const};

	side.gaps = [...side.gaps, gap];

	// how far along the other one, which goes the other way
	const start = (side.ax - facing.ax) * -(side.bx - side.ax) / lengthOf(side) + (side.az - facing.az) * -(side.bz - side.az) / lengthOf(side);

	facing.gaps = [...facing.gaps, {...gap, from: start - from - width, to: start - from}];

	return {
		middle, inward: [side.inX, side.inZ],
		partition: {ax: side.ax, az: side.az, bx: side.bx, bz: side.bz, from, to: from + width, lintel: top}
	};
}

const copy = (sides: Side[]): Side[] => sides.map(side => ({...side, gaps: [...side.gaps]}));

function getGapMiddle(side: Side, {from, to}: Gap): Point {
	const share = (from + to) / 2 / lengthOf(side);

	return [side.ax + (side.bx - side.ax) * share, side.az + (side.bz - side.az) * share];
}

/** The inside walls of a floor but those within a flat, each once */
function getSolidWalls(rooms: Side[][], withDoor: Partition[], lintel: number): Partition[] {
	const walls = [...withDoor];
	const isSame = (a: number, b: number, c: number, d: number): boolean => Math.hypot(a - c, b - d) < 0.02;

	for (const {ax, az, bx, bz, isPartition} of rooms.flat()) {
		if (isPartition && !walls.some(w => (
			isSame(ax, az, w.ax, w.az) && isSame(bx, bz, w.bx, w.bz) || isSame(ax, az, w.bx, w.bz) && isSame(bx, bz, w.ax, w.az)
		))) {
			walls.push({ax, az, bx, bz, from: 0, to: 0, lintel, isSolid: true});
		}
	}

	return walls;
}

/** The places for the corridor and the stairs, the best first */
function *findCores(floors: FloorShape[], door: HouseRequest['door'], unit: number): Generator<Core> {
	const ground = floors[0].sides;
	const longest = ground.reduce((a, b) => lengthOf(b) > lengthOf(a) ? b : a);
	const l = lengthOf(longest);
	const along: Point = [(longest.bx - longest.ax) / l, (longest.bz - longest.az) / l];
	const inward: Point = [door.inX, door.inZ];

	for (const axis of [along, [-along[1], along[0]] as Point]) {
		const towards = dot(...inward, axis);
		const isAtEnd = Math.abs(towards) > 0.9;
		const across: Point = [-axis[1], axis[0]];
		const facing = dot(...inward, across);

		if (!isAtEnd && Math.abs(facing) < 0.9) {
			continue;
		}

		const turned = ([x, z]: Point, isTurned: boolean): Point => isTurned ? [-x, -z] : [x, z];
		const u = turned(axis, isAtEnd && towards < 0);

		for (const v of isAtEnd ? [across, turned(across, true)] : [turned(across, facing < 0)]) {
			const inU = floors.map(({sides}) => getRange(sides, u)), inV = floors.map(({sides}) => getRange(sides, v));
			const [low, high] = [Math.max(...inU.map(r => r[0])), Math.min(...inU.map(r => r[1]))];
			const [front, back] = [Math.max(...inV.map(r => r[0])), Math.min(...inV.map(r => r[1]))];
			const depth = (back - front) / unit;
			const [atU, atV] = [dot(door.x, door.z, u), dot(door.x, door.z, v)];
			const bands: [number | null, number][] = [];

			if (depth >= CorridorWidth + StairsDepth + LeastDepth) {
				const to = isAtEnd ? atV + CorridorWidth / 2 * unit : back - Math.max(StairsDepth, (depth - CorridorWidth) / 2) * unit;

				bands.push(...BandShifts.map((shift): [number, number] => [to + (shift - CorridorWidth) * unit, to + shift * unit]));
			}

			if (depth >= (isAtEnd ? CorridorWidth : WideCorridor) + StairsDepth && depth < 14) {
				const to = front + (isAtEnd ? CorridorWidth + 0.15 : WideCorridor) * unit;

				bands.push(...BandShifts.slice(0, 2).map((shift): [null, number] => [null, to + shift * unit]));
			}

			for (const [from, to] of bands) {
				if (back - to < StairsDepth * unit - 1e-6 || from !== null && from - front < LeastDepth * unit) {
					continue;
				}

				const width = (StairsWidth + ShaftWidth) * unit;
				const wanted = isAtEnd ? (low + high) / 2 : atU;
				const least = LeastWidth * unit;
				const first = low + (isAtEnd ? LobbyWidth * unit : 0);
				const starts = new Set<number>();

				for (const shift of CoreShifts) {
					let start = wanted - width / 2 + shift * unit;

					// at an end of the house, or with room for a flat there
					start = start < first + least ? start < first + least / 2 ? first : first + least : start;
					start = start + width > high - least ? start + width > high - least / 2 ? high - width : high - least - width : start;

					if (start < first - 1e-6 || [...starts].some(s => Math.abs(s - start) < 0.1 * unit)) {
						continue;
					}

					starts.add(start);

					for (const isMirrored of [false, true]) {
						// the steps go up along the outer side of the two cells, the shaft is on their open side
						const middle = start + (isMirrored ? ShaftWidth : StairsWidth) * unit;
						const cells: [number, number][] = [[start, middle], [middle, start + width]];

						yield {
							frame: {u, v}, from, to, isAtEnd, isMirrored,
							stairs: cells[isMirrored ? 1 : 0], shaft: cells[isMirrored ? 0 : 1]
						};
					}
				}
			}
		}
	}
}

/** The windows along the steps are only on the outside */
const clearFlight = (sides: Side[], flight: Flight): Side[] => (
	sides.map(side => ({...side, gaps: side.gaps.filter(gap => !isBesideFlight(side, gap, flight))}))
);

type Scale = Required<Pick<House, 'unit' | 'meter'>>;

/** Where no door may open on: the steps, and on the ground floor the front door */
const getTaken = (flight: Flight, unit: number, entrance: Point[] | null): Point[][] => [
	getStrip(flight, 0, flight.run, -flight.width / 2, (StairWidth / 2 + SideRoom) * unit), ...entrance ? [entrance] : []
];

interface Found {
	core: Core;
	flight: Flight;
	/** Of the floors from the lowest one on that go with this core */
	layouts: Layout[];
	sides: Side[][];
	closed: number;
}

/**
 * The place for the corridor and the stairs that goes with the most floors, the same on all of them
 * @param least so many floors have to go with it
 */
function *findCore({floors, door}: HouseRequest, {unit, meter}: Scale, least: number): Generator<void, Found | null> {
	const entrance = getEntrance(door, unit);
	let found: Found = null;
	let compared = 0;

	for (const core of findCores(floors, door, unit)) {
		yield;

		const layouts: Layout[] = [];
		const outlines: Side[][] = [];
		let flight: Flight = null;

		for (const [level, {sides}] of floors.entries()) {
			// the wall that the steps go up along is an outer one at the end of the house
			const [low, high] = getRange(sides, core.frame.u);
			const edge = core.isMirrored ? high - core.stairs[1] : core.stairs[0] - low;
			const own = getFlight(core, unit, edge < 0.05 * unit ? sides[0].inset : Half * unit);

			// the same place on every floor
			if (flight && Math.hypot(own.x - flight.x, own.z - flight.z) > 0.01 * unit) {
				break;
			}

			flight = own;

			const outline = clearFlight(sides, flight);
			const layout = layOut(outline, core, unit, meter, level ? null : door);
			const strip = getStrip(flight, -Landing * unit, flight.run + Landing * unit, -flight.width / 2, flight.width / 2 + Landing * unit);

			if (!layout || !isFree(strip, layout.hall) || level === 0 && (
				overlaps(strip, entrance) || !isInRing(door.x + door.inX * unit, door.z + door.inZ * unit, getCorners(layout.hall))
			)) {
				break;
			}

			outlines.push(outline);
			layouts.push(layout);
		}

		if (layouts.length >= least) {
			// a part of a house with a notch may not touch the hall: then other places are better, if there are any
			let closed = 0;

			for (const [level, {hall, flats}] of layouts.entries()) {
				yield;
				closed += flats.filter(flat => !canConnect(flat, hall, unit, getTaken(flight, unit, level ? null : entrance))).length;
			}

			compared++;

			const more = layouts.length - (found?.layouts.length ?? 0);

			if (!found || more > 0 || more === 0 && closed < found.closed) {
				found = {core, flight, layouts, sides: outlines, closed};
			}

			if (!closed && layouts.length === floors.length || compared >= Compared) {
				break;
			}
		}
	}

	return found;
}

/** Doors, flats and their rooms on one floor */
function *planStorey(
	{core: {frame: {u, v}, to, shaft}, flight}: Pick<Found, 'core' | 'flight'>, layout: Layout, sides: Side[],
	{floorHeight, ceilingHeight}: Pick<FloorShape, 'floorHeight' | 'ceilingHeight'>, {unit, meter}: Scale,
	entrance: Point[] | null, storeys: number, random: () => number
): Generator<void, Storey> {
	const hall = copy(layout.hall);
	const lintel = floorHeight + Math.min(InnerDoorHeight * unit, ceilingHeight - floorHeight - 0.1 * unit);
	const taken = getTaken(flight, unit, entrance);
	const doorways: Partition[] = [];
	const doors: Point[] = [];
	const rooms: Side[][] = [hall];
	const flats: Flat[] = [];
	const inner: Partition[] = [];
	const closed: Side[][] = layout.shaft ? [layout.shaft] : [];

	for (const shape of [...layout.flats, ...layout.store ? [layout.store] : []]) {
		yield;

		const room = copy(shape);
		const way = connect(room, hall, floorHeight, lintel, unit, taken, doors, random);

		yield;

		if (!way) {
			closed.push(room);
			continue;
		}

		doorways.push(way.partition);
		doors.push(way.middle);

		if (shape === layout.store) {
			rooms.push(room);
			continue;
		}

		const [x, z] = way.middle;
		const [inX, inZ] = way.inward;
		const threshold = getStrip(
			{...flight, x, z, upX: inX, upZ: inZ, openX: -inZ, openZ: inX}, 0, DoorClearance * unit,
			-InnerDoorWidth / 2 * unit, InnerDoorWidth / 2 * unit
		);
		const cut = yield* divideFloor(
			{sides: room, floorHeight, ceilingHeight}, unit, random, [threshold], [threshold], {
				rooms: countFlatRooms(Math.abs(getSignedArea(getCorners(room))) / meter ** 2),
				reached: [[x + inX * 0.5 * unit, z + inZ * 0.5 * unit]], entrance: {x, z, nx: inX, nz: inZ}, attempts: FlatAttempts
			}, meter
		);
		const first = cut.rooms.findIndex(sides => isInRing(x + inX * 0.3 * unit, z + inZ * 0.3 * unit, getCorners(sides)));
		const ordered = [cut.rooms[first], ...cut.rooms.filter((_, i) => i !== first)];

		flats.push({rooms: ordered.map((_, i) => rooms.length + i)});
		rooms.push(...ordered);
		inner.push(...cut.partitions);
	}

	yield;

	// nobody gets in by a window where there is no way on, or a wall stands behind it
	const outline = sides.map(side => ({...side, gaps: side.gaps.filter(gap => {
		const [x, z] = getGapMiddle(side, gap);

		return rooms.some(room => room.some(o => !o.isPartition && o.gaps.some(g => {
			const [gx, gz] = getGapMiddle(o, g);

			return Math.hypot(gx - x, gz - z) < 0.05 * unit && Math.abs(g.bottom - gap.bottom) < 1e-3;
		})));
	})}));
	const at = (shaft[0] + shaft[1]) / 2;
	const lift: Lift = {x: u[0] * at + v[0] * to, z: u[1] * at + v[1] * to, inX: -v[0], inZ: -v[1]};

	return {
		sides: outline, floorHeight, ceilingHeight, rooms, flats,
		partitions: [...getSolidWalls([...layout.flats, ...layout.store ? [layout.store] : [], ...closed], doorways, lintel), ...inner],
		hole: entrance ? null : getStairHole(flight), ...storeys >= LiftStoreys ? {lift} : {}
	};
}

/** @param outlines of the floors that are different */
function createHouse(planned: Storey[], flight: Flight, outlines: Side[][], {unit, meter}: Scale, seed: number): House {
	const corners = outlines.flatMap(getCorners);
	const [xs, zs] = [corners.map(p => p[0]), corners.map(p => p[1])];

	return {
		storeys: planned, unit, meter, seed,
		flights: planned.slice(1).map(({floorHeight}, i) => ({...flight, bottom: planned[i].floorHeight, top: floorHeight})),
		bounds: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
	};
}

/**
 * Every floor at once
 * @param storeys of the whole house, more than it has `floors` to walk on where it is high
 */
export default function *planBlockInSteps(request: HouseRequest, storeys: number): Generator<void, House | null> {
	const {floors, unit, meter = unit, seed, door} = request;
	const scale = {unit, meter};
	const found = floors.length < 2 ? null : yield* findCore(request, scale, floors.length);

	if (!found) {
		return null;
	}

	const random = createRandom(seed);
	const planned: Storey[] = [];

	for (const [level, floor] of floors.entries()) {
		planned.push(yield* planStorey(
			found, found.layouts[level], found.sides[level], floor, scale, level ? null : getEntrance(door, unit), storeys, random
		));
	}

	return createHouse(planned, found.flight, found.sides, scale, seed);
}

/** The numbers of one floor of a high block: the floors come and go in any order, so each has its own */
const createFloorRandom = (seed: number, level: number): (() => number) => createRandom((seed + level * 49979687) % 2147483646);

/** Apart from `planTowerInSteps`, or the house would hold on to all that was at hand there */
function createFloorPlanner(
	found: Pick<Found, 'core' | 'flight'>, planned: Storey[], storeys: number,
	addWindows: (floor: FloorShape) => Side[], scale: Scale, seed: number
): House['planFloor'] {
	return function *(level: number): Generator<void> {
		const storey = planned[level];
		const {floorHeight, ceilingHeight, bare} = storey;
		const {core, flight} = found;
		const withWindows = clearFlight(addWindows({sides: bare, floorHeight, ceilingHeight}), flight);

		yield;

		// walls step aside for windows: should that leave no room for a flat, the windows are only on the outside
		const layout = layOut(withWindows, core, scale.unit, scale.meter, null);
		const plain = layout ? null : clearFlight(bare, flight);

		yield;

		const rooms = yield* planStorey(
			found, layout ?? layOut(plain, core, scale.unit, scale.meter, null), plain ?? withWindows, storey, scale, null, storeys,
			createFloorRandom(seed, level)
		);

		// at once, as the work may be given up halfway
		Object.assign(storey, rooms);
	};
}

/**
 * A house with more floors than are worked out at once (#1189): only the ground floor is, the others have their outline,
 * their height and the stairs, until `House.planFloor` is asked for one. It ends below the first floor that the stairs do
 * not go with, as where a tower gets narrower
 * @param request `floors` above the ground floor have no windows; floors alike share their `sides`
 * @param storeys of the whole house
 * @param addWindows gives the sides of such a floor with its windows
 */
export function *planTowerInSteps(
	request: HouseRequest, storeys: number, addWindows: (floor: FloorShape) => Side[]
): Generator<void, House | null> {
	const {floors, unit, meter = unit, seed, door} = request;
	const scale = {unit, meter};
	const different = floors.filter(({sides}, i) => floors.findIndex(o => o.sides === sides) === i);
	const found = different.length < 2 ? null : yield* findCore({...request, floors: different}, scale, 2);

	if (!found) {
		return null;
	}

	const {core, flight, layouts} = found;
	const fitting = different.slice(0, layouts.length).map(({sides}) => sides);
	const end = floors.findIndex(({sides}) => !fitting.includes(sides));
	const used = end < 0 ? floors : floors.slice(0, end);
	const planned: Storey[] = [
		yield* planStorey(found, layouts[0], found.sides[0], floors[0], scale, getEntrance(door, unit), storeys, createFloorRandom(seed, 0)),
		...used.slice(1).map(({sides, floorHeight, ceilingHeight}): Storey => ({
			sides, bare: sides, floorHeight, ceilingHeight, rooms: [], partitions: [], flats: [], hole: getStairHole(flight)
		}))
	];

	return {
		...createHouse(planned, flight, fitting, scale, seed),
		planFloor: createFloorPlanner({core, flight}, planned, storeys, addWindows, scale, seed)
	};
}
