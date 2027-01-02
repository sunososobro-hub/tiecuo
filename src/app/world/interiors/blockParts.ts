import {
	crossRoom, divide, DoorClearance, Flight, Gap, getStrip, House, HouseRequest, InnerDoorWidth, isFree, JambWidth, lengthOf, Lift, overlaps,
	PartitionThickness, Point, Side, SideRoom, StairWidth
} from "./housePlan";

// What the floors of a block of flats are cut with and put together from (#1189): see blockPlan.ts and blockWings.ts

/** Meters. A wall between two flats may step aside this far for a window */
export const Slack = 0.9;
const Nudge = 0.15;
export const Half = PartitionThickness / 2;

/** One floor of a block before anything has a door */
export interface Layout {
	hall: Side[];
	flats: Side[][];
	/** What is left over and belongs to nobody */
	stores: Side[][];
	shaft: Side[] | null;
}

export type Scale = Required<Pick<House, 'unit' | 'meter'>>;

/** The place for the corridor and the stairs that was chosen for a house */
export interface Found {
	flight: Flight;
	/** Where the door of the lift is, if the house has one */
	lift: Lift | null;
	/** Of the floors from the lowest one on that go with this place */
	layouts: Layout[];
	/** And their outlines, without the windows that the steps are in the way of */
	sides: Side[][];
	/** So many flats have no way to the hall */
	closed: number;
	/** Cuts one more floor with the same corridor and stairs. `door`: the front door, only on the ground floor. Null if it does not fit in */
	cut: (sides: Side[], door: HouseRequest['door'] | null) => Generator<void, Layout | null>;
}

/** Square meters: as large as a flat is wanted, and the least */
export const [WantedFlat, LeastFlat] = [72, 15];
/** With so many storeys there is a lift */
export const LiftStoreys = 6;

/** Where no door may open on: the steps, and on the ground floor the front door */
export const getTaken = (flight: Flight, unit: number, entrance: Point[] | null): Point[][] => [
	getStrip(flight, 0, flight.run, -flight.width / 2, (StairWidth / 2 + SideRoom) * unit), ...entrance ? [entrance] : []
];

export const dot = (x: number, z: number, [nx, nz]: Point): number => x * nx + z * nz;

export function getRange(sides: Side[], n: Point): [number, number] {
	const values = sides.map(({ax, az}) => dot(ax, az, n));

	return [Math.min(...values), Math.max(...values)];
}

export const getMiddle = (sides: Side[], n: Point): number => {
	const [low, high] = getRange(sides, n);

	return (low + high) / 2;
};

/**
 * Cuts a room along p · n = c: the low part first. Null where that cuts through a doorway or a slanting wall, or in more than two
 * @param isStrict a window in the way is left out, it is only on the outside then as those along steps are. Otherwise that is null too
 */
export function split(room: Side[], n: Point, c: number, unit: number, isStrict: boolean = true): [Side[], Side[]] | null {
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
export function splitNear(sides: Side[], n: Point, c: number, unit: number, slack: number = Slack): [Side[], Side[]] | null {
	for (let off = 0; off <= slack + 1e-6; off += Nudge) {
		const parts = split(sides, n, c + off * unit, unit, false) ?? (off ? split(sides, n, c - off * unit, unit, false) : null);

		if (parts) {
			return parts;
		}
	}

	return split(sides, n, c, unit);
}

/** Two sides that lie on each other from both rooms: how far along the first one the second one starts and ends */
export function getShared(s: Side, t: Side): [number, number] | null {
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
export function straighten(sides: Side[]): Side[] {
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
export function join(one: Side[], other: Side[]): Side[] | null {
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

/** A place for a doorway between two rooms: how far along one of the sides of the first it starts */
export interface DoorPlace {
	side: Side;
	facing: Side;
	from: number;
	middle: Point;
	/** To the nearer end of the wall */
	aside: number;
}

/** All places for a doorway. `taken`: what it may not open on */
export function *findDoorPlaces(room: Side[], hall: Side[], unit: number, taken: Point[][]): Generator<DoorPlace> {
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

export const canConnect = (...rooms: Parameters<typeof findDoorPlaces>): boolean => !findDoorPlaces(...rooms).next().done;
