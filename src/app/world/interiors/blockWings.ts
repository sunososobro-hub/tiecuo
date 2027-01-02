import {
	divide, DoorClearance, Flight, getCorners, getEntrance, getSignedArea, getStrip, HouseRequest, InnerDoorWidth, isBesideFlight, isFree,
	isInRing, JambWidth, Landing, lengthOf, Lift, overlaps, Point, Side, StairRun, StairWidth
} from "./housePlan";
import {canConnect, dot, Found, getShared, getTaken, Half, join, Layout, LeastFlat, LiftStoreys, Scale, straighten, WantedFlat} from "./blockParts";

// A floor of a block of flats that no straight corridor goes with (#1189): an L, a U, one askew, very deep, very shallow or
// very small. The hall with the stairs is put behind the front door first, the same on every floor. Then whatever lies beside
// it is cut into flats; where that is too much or too deep to have them all at the hall, a corridor goes on from the hall into
// it, and both sides of that are cut in the same way. Pure rules, as in blockPlan.ts

/** Meters, like everything that follows but the areas: across the hall with the steps along one wall, the least and a wide one */
const HallWidths = [StairWidth + Landing + 0.75, StairWidth + Landing + 1.5];
/** And from the front door to its far end: the door opens, one comes to the foot of the steps, and off them above */
const FootAt = 1.9 + Landing + 0.1;
const HallDepth = FootAt + StairRun + Landing + 0.3;
/** The same where the steps go along the wall across from the door */
const AcrossWidth = StairRun + 2 * Landing + 0.6;
const AcrossDepth = 1.9 + Landing + StairWidth + 0.35;
/** Such a hall does not go on to the far wall of a house deeper than this */
const MostAcross = 8.5;
/** And the other kind is a corridor by itself up to this depth */
const MostThrough = 18;
/** The way past the steps is wider than a landing by this much, and the wall behind them no farther off: one could get in there */
const [Passing, Behind] = [0.25, 0.36];
/** Square meters of the hall: more is a waste, as beside a slanting wall */
const MostHall = 48;
/** What is left beside the hall is no narrower than this, or the hall takes it in, up to so much */
const [LeastRest, MostTaken] = [3.1, 4.6];
/** From the middle of the front door to a wall of the hall */
const DoorSide = 1.05;
/** A corridor, between the middles of its walls */
const CorridorWidth = 1.7;
/** What is left beside a corridor is this deep, or no larger than so many square meters */
const [LeastBeside, MostScrap] = [3.2, 6];
/** Of the walls that a doorway goes into */
const LeastFront = InnerDoorWidth + 2 * (Half + JambWidth) + 0.05;
/** A flat has room for a circle of this radius somewhere, and is no larger than this many squares around that circle */
const [LeastRadius, MostSquares] = [1.4, 5.5];
/** Between two walls of a flat: less than this is no way through, and square meters behind it that do not matter */
const [NeckWidth, LeastCorner] = [1.1, 3];
/** Nobody has farther from the hall to the far end of a flat */
const MostDepth = 17;
/** And no corridor goes into what is less deep than this */
const LeastDeep = 9;
/** Square meters: a flat where nothing smaller can be had */
const MostFlat = 170;
/** The shaft of a lift, both ways */
const ShaftSize = 1.7;
/** So many ways of cutting are tried for a part of a floor, for a whole floor, and so many halls that will do are compared */
const [TriedCuts, TriedInAll, Compared] = [5, 60, 4];
/** Between places that are tried along a front, and no more than so many of them */
const Step = 0.6;
const MostSteps = 14;

/** A wall meets another one no more askew than this: the cosine of 60 degrees */
const LeastSquare = 0.5;

interface Hall {
	/** The way in, and across it */
	v: Point;
	u: Point;
	/** Behind the front door */
	at: Point;
	/** Where it ends, along u and v. Null where that is the outer wall */
	low: number | null;
	high: number | null;
	back: number | null;
	flight: Flight;
	lift: Lift | null;
}

interface Chop {
	low: Side[];
	high: Side[];
	length: number;
	/** So many windows are lost by it */
	windows: number;
}

const rotate = ([x, z]: Point): Point => [-z, x];

/** Cuts a room along p · n = c, only from wall to wall at this place: a room with notches may be crossed there more than once */
function chop(room: Side[], n: Point, c: number, [x, z]: Point, unit: number): Chop | null {
	const t = rotate(n);
	const at = dot(x, z, t);
	const hits = room.flatMap((side, i) => {
		const [da, db] = [dot(side.ax, side.az, n) - c, dot(side.bx, side.bz, n) - c];

		if (da > 0 === db > 0) {
			return [];
		}

		const share = da / (da - db);
		const [px, pz] = [side.ax + (side.bx - side.ax) * share, side.az + (side.bz - side.az) * share];

		return [{side: i, s: share * lengthOf(side), x: px, z: pz, t: dot(px, pz, t)}];
	}).sort((a, b) => a.t - b.t);
	const first = hits.findIndex((hit, i) => i % 2 === 0 && hit.t <= at && hits[i + 1]?.t >= at);

	if (first < 0) {
		return null;
	}

	const [a, b] = [hits[first], hits[first + 1]];
	const reach = 3 * Half * unit;

	// it meets both walls squarely enough for a corner
	if (b.t - a.t < unit || [a, b].some(({side}) => Math.abs(room[side].inX * t[0] + room[side].inZ * t[1]) < LeastSquare)) {
		return null;
	}

	let windows = 0;
	let hasDoor = false;
	const sides = room.map((side, i) => ({...side, gaps: side.gaps.filter(({from, to, kind}) => {
		const isHit = [a, b].some(o => o.side === i && o.s > from - reach && o.s < to + reach);

		windows += isHit ? 1 : 0;
		hasDoor ||= isHit && kind === 'door';

		return !isHit;
	})}));

	if (hasDoor) {
		return null;
	}

	const parts = divide(sides, {a, b}, null, Half * unit);
	// the new wall comes last, and looks into its own room
	const wall = parts[0][parts[0].length - 1];
	const [high, low] = dot(wall.inX, wall.inZ, n) > 0 ? parts : [parts[1], parts[0]];

	return {low, high, length: b.t - a.t, windows};
}

const getArea = (sides: Side[], meter: number): number => Math.abs(getSignedArea(getCorners(sides))) / meter ** 2;

/** From a place to the nearest wall this way */
function getReach(sides: Side[], [x, z]: Point, way: Point): number {
	const across = rotate(way);

	return sides.reduce((least, {ax, az, bx, bz}) => {
		const [da, db] = [dot(ax - x, az - z, across), dot(bx - x, bz - z, across)];

		if (da > 0 === db > 0) {
			return least;
		}

		const share = da / (da - db);
		const far = dot(ax + (bx - ax) * share - x, az + (bz - az) * share - z, way);

		return far > 0 ? Math.min(least, far) : least;
	}, Infinity);
}

/** Is there room for a circle this large? Asked for every part of a floor that is tried, so it stops at the first place */
function hasRoom(sides: Side[], radius: number, unit: number): boolean {
	const ring = getCorners(sides);
	const [xs, zs] = [ring.map(p => p[0]), ring.map(p => p[1])];
	const [left, top] = [Math.min(...xs) + radius, Math.min(...zs) + radius];
	const [width, height] = [Math.max(...xs) - radius - left, Math.max(...zs) - radius - top];

	if (width < 0 || height < 0) {
		return false;
	}

	const lines = sides.map(({ax, az, bx, bz}) => ({ax, az, dx: bx - ax, dz: bz - az, square: (bx - ax) ** 2 + (bz - az) ** 2}));
	const [columns, rows] = [width, height].map(l => Math.min(20, Math.ceil(l / (0.6 * unit))));
	const isClear = (x: number, z: number): boolean => lines.every(({ax, az, dx, dz, square}) => {
		const share = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / square));

		return (x - ax - dx * share) ** 2 + (z - az - dz * share) ** 2 >= radius * radius;
	});

	for (let i = 0; i <= columns; i++) {
		for (let k = 0; k <= rows; k++) {
			// from the middle on
			const [a, b] = [[i, columns], [k, rows]].map(([n, all]) => all ? 0.5 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) / all : 0.5);
			const [x, z] = [left + Math.min(1, Math.max(0, a)) * width, top + Math.min(1, Math.max(0, b)) * height];

			if (isClear(x, z) && isInRing(x, z, ring)) {
				return true;
			}
		}
	}

	return false;
}

/** Is there a neck in this part that nobody gets through, with more than a corner behind it */
function hasNeck(sides: Side[], unit: number): boolean {
	const ring = getCorners(sides);
	const isLarge = (shape: Point[]): boolean => Math.abs(getSignedArea(shape)) > LeastCorner * unit ** 2;

	return sides.some((side, i) => {
		const before = sides[(i + sides.length - 1) % sides.length];
		const [x, z] = ring[i];

		// only a corner that stands out into the room makes one
		if ((side.bx - side.ax) * before.inX + (side.bz - side.az) * before.inZ > -1e-3) {
			return false;
		}

		return sides.some(({ax, az, bx, bz}, k) => {
			if (k === i || k === (i + sides.length - 1) % sides.length) {
				return false;
			}

			const share = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
			const at: Point = [ax + (bx - ax) * share, az + (bz - az) * share];

			if (Math.hypot(at[0] - x, at[1] - z) > NeckWidth * unit || !isInRing((at[0] + x) / 2, (at[1] + z) / 2, ring)) {
				return false;
			}

			const count = (k - i + ring.length) % ring.length;
			const one = [...Array.from({length: count + 1}, (_, n) => ring[(i + n) % ring.length]), at];
			const other = [at, ...Array.from({length: ring.length - count}, (_, n) => ring[(k + 1 + n) % ring.length])];

			return isLarge(one) && isLarge(other);
		});
	});
}

/** A stretch of wall between a part of the floor and the hall */
interface Front {
	from: Point;
	to: Point;
	length: number;
	/** Along it, and away from the hall */
	along: Point;
	away: Point;
}

const getFronts = (part: Side[], hall: Side[]): Front[] => part.flatMap(side => hall.flatMap(facing => {
	const shared = getShared(side, facing);

	if (!shared) {
		return [];
	}

	const l = lengthOf(side);
	const along: Point = [(side.bx - side.ax) / l, (side.bz - side.az) / l];
	const at = (s: number): Point => [side.ax + along[0] * s, side.az + along[1] * s];
	const [low, high] = [Math.max(0, shared[0]), Math.min(l, shared[1])];

	return [{from: at(low), to: at(high), length: high - low, along, away: [side.inX, side.inZ] as Point}];
}));

/** What a part of a floor came to */
type Served = Pick<Layout, 'hall' | 'flats' | 'stores'>;

interface Way {
	score: number;
	/** Without a corridor the parts are at the hall already */
	corridor: Side[] | null;
	parts: Side[][];
}

/** Cuts the parts of one floor beside its hall into flats */
class Cutter {
	private left: number = TriedInAll;

	public constructor(private readonly scale: Scale, private readonly taken: Point[][]) {
	}

	/** All parts one after the other, each with the corridors of those before. Null if one of them cannot be reached */
	public *serveAll(parts: Side[][], hall: Side[]): Generator<void, Served | null> {
		const all: Served = {hall, flats: [], stores: []};

		for (const part of parts) {
			const served = yield* this.serve(part, all.hall);

			if (!served) {
				return null;
			}

			all.hall = served.hall;
			all.flats.push(...served.flats);
			all.stores.push(...served.stores);
		}

		return all;
	}

	private *serve(part: Side[], hall: Side[]): Generator<void, Served | null> {
		const {unit, meter} = this.scale;
		const area = getArea(part, meter);

		yield;

		if (area < LeastFlat || area < 2 * LeastFlat && !hasRoom(part, unit, unit)) {
			return {hall, flats: [], stores: [part]};
		}

		const fronts = getFronts(part, hall);
		const depth = Math.max(0, ...getCorners(part).map(([x, z]) => Math.min(...fronts.map(({from, along, length}) => {
			const s = Math.max(0, Math.min(length, dot(x - from[0], z - from[1], along)));

			return Math.hypot(x - from[0] - along[0] * s, z - from[1] - along[1] * s);
		}))));
		const isFlat = area < MostFlat && depth <= MostDepth * unit && fronts.some(({length}) => length >= LeastFront * unit - 0.1) &&
			!hasNeck(part, unit) && hasRoom(part, Math.max(LeastRadius * unit, Math.sqrt(area / MostSquares) * meter / 2), unit) &&
			canConnect(part, hall, unit, this.taken);
		const flat: Served = {hall, flats: [part], stores: []};

		if (isFlat && area < WantedFlat * 1.5) {
			return flat;
		}

		const cuts = this.findCuts(part, fronts, area);
		// where the hall goes all along it already, one more corridor would only make that wider
		const corridors = cuts.length && depth < LeastDeep * unit ? [] : this.findCorridors(part, fronts, area, depth / unit);
		const ways = [...cuts, ...corridors].sort((a, b) => a.score - b.score);

		yield;

		for (const {corridor, parts} of ways.slice(0, TriedCuts)) {
			if (this.left-- <= 0) {
				break;
			}

			const wider = corridor ? join(hall, corridor) : hall;
			const served = wider && (yield* this.serveAll(parts, wider));

			if (served) {
				return served;
			}
		}

		return isFlat ? flat : null;
	}

	/** One wall away from the hall, with a front on both sides of it */
	private findCuts(part: Side[], fronts: Front[], area: number): Way[] {
		const {unit, meter} = this.scale;
		const count = Math.max(2, Math.round(area / WantedFlat));
		const ways: Way[] = [];

		for (const front of fronts.filter(({length}) => length >= 2 * LeastFront * unit)) {
			for (const away of this.getWays(part, front)) {
				for (let s = LeastFront * unit; s <= front.length - LeastFront * unit; s += Math.max(Step * unit, front.length / MostSteps)) {
					const cut = this.chopAt(part, front, away, s);

					if (!cut) {
						continue;
					}

					const share = getArea(cut.low, meter) / area * count;
					const isScrap = Math.min(getArea(cut.low, meter), getArea(cut.high, meter)) < LeastFlat;
					// a whole number of flats on both sides of it
					const off = Math.abs(share - Math.max(1, Math.min(count - 1, Math.round(share))));

					if (!isScrap) {
						ways.push({score: off + cut.windows * 0.1 + cut.length / (20 * unit), corridor: null, parts: [cut.low, cut.high]});
					}
				}
			}
		}

		return ways;
	}

	/** Two walls away from the hall with a corridor between them, or one along an outer wall */
	private findCorridors(part: Side[], fronts: Front[], area: number, depth: number): Way[] {
		const {unit, meter} = this.scale;
		const width = CorridorWidth * unit;
		const ways: Way[] = [];

		for (const front of fronts.filter(({length}) => length >= width)) {
			const {from, along, length} = front;
			const isOpen = (s: number): boolean => {
				const at = (p: number, out: number): Point => [
					from[0] + along[0] * p - front.away[0] * out, from[1] + along[1] * p - front.away[1] * out
				];
				const e = 0.15 * unit;
				const mouth = [at(s + e, 0.01), at(s + width - e, 0.01), at(s + width - e, DoorClearance * unit), at(s + e, DoorClearance * unit)];

				return !this.taken.some(o => overlaps(o, mouth));
			};
			const step = Math.max(Step * unit, length / MostSteps);
			const places = Array.from({length: Math.floor((length - width) / step) + 1}, (_, i) => i * step);

			if (length - width - places[places.length - 1] > 0.05 * unit) {
				places.push(length - width);
			}

			for (const away of this.getWays(part, front)) {
				for (const s of places.filter(isOpen)) {
					const isFirst = s < 1e-6, isLast = s > length - width - 1e-6;
					const before = isFirst ? null : this.chopAt(part, front, away, s);
					const after = isLast ? null : this.chopAt(before?.high ?? part, front, away, s + width);

					if (!before && !isFirst || !after && !isLast || !before && !after) {
						continue;
					}

					const corridor = after?.low ?? before.high;
					const long = Math.max(before?.length ?? 0, after?.length ?? 0);

					// along an outer wall that turns away it would be a room
					if (getArea(corridor, 1) > width * long * 1.35) {
						continue;
					}

					const beside = [...before ? [{part: before.low, length: before.length}] : [], ...after ? [{part: after.high, length: after.length}] : []];

					// what is left beside it is deep enough for a flat, or next to nothing
					if (beside.some(({part: o, length: l}) => getArea(o, 1) < LeastBeside * unit * l && getArea(o, meter) > MostScrap)) {
						continue;
					}

					const parts = beside.map(o => o.part);
					const areas = parts.map(o => getArea(o, meter));
					const scraps = areas.filter(a => a < LeastFlat).reduce((sum, a) => sum + a, 0);

					ways.push({
						corridor, parts,
						// deep parts need it, and it is best in the middle of them
						score: 0.55 - Math.min(0.6, Math.max(0, depth - 11) * 0.12) + scraps / area * 3 +
							(areas.length > 1 ? Math.abs(areas[0] - areas[1]) / area : 0.25) * 0.5 +
							((before?.windows ?? 0) + (after?.windows ?? 0)) * 0.05
					});
				}
			}
		}

		return ways;
	}

	private chopAt(part: Side[], {from, along, away}: Front, way: Point, s: number): Chop | null {
		const near = 0.05 * this.scale.unit;
		const at: Point = [from[0] + along[0] * s + away[0] * near, from[1] + along[1] * s + away[1] * near];
		const across: Point = [way[1], -way[0]];
		const n: Point = dot(...across, along) > 0 ? across : [-across[0], -across[1]];

		return chop(part, n, dot(...at, n), at, this.scale.unit);
	}

	/** Straight away from the hall, and along the walls of a part that lies askew */
	private getWays(part: Side[], {away}: Front): Point[] {
		const ways = [away];

		for (const side of [...part].sort((a, b) => lengthOf(b) - lengthOf(a)).slice(0, 3)) {
			const l = lengthOf(side);
			const way: Point = [(side.bx - side.ax) / l, (side.bz - side.az) / l];
			const towards = dot(...way, away);

			if (Math.abs(towards) > 0.72 && !ways.some(o => Math.abs(dot(...o, way)) > 0.998)) {
				ways.push(towards > 0 ? way : [-way[0], -way[1]]);
			}
		}

		return ways;
	}
}

/** Takes the shaft out of the part of the floor behind the door of the lift. Null if it does not fit in */
function carveShaft(parts: Side[][], {x, z, inX, inZ}: Lift, unit: number): {parts: Side[][]; shaft: Side[]} | null {
	const away: Point = [-inX, -inZ];
	const along = rotate(away);
	const size = ShaftSize / 2 * unit;
	const inside: Point = [x + away[0] * 0.05 * unit, z + away[1] * 0.05 * unit];
	const index = parts.findIndex(part => isInRing(...inside, getCorners(part)));
	const at = (s: number): Point => [inside[0] + along[0] * s, inside[1] + along[1] * s];

	if (index < 0) {
		return null;
	}

	const part = parts[index];
	const [low, high] = [getReach(part, inside, [-along[0], -along[1]]), getReach(part, inside, along)];
	const middle = dot(x, z, along);
	// at a wall already, or with room for more than a gap
	const isAt = (reach: number): boolean => Math.abs(reach - size) < 0.1 * unit;

	if ([low, high].some(reach => !isAt(reach) && reach < size + 0.5 * unit)) {
		return null;
	}

	const before = isAt(low) ? null : chop(part, along, middle - size, at(-size), unit);
	const after = isAt(high) ? null : chop(before?.high ?? part, along, middle + size, at(size), unit);

	if (!before && !isAt(low) || !after && !isAt(high)) {
		return null;
	}

	const end = chop(after?.low ?? before?.high ?? part, away, dot(x, z, away) + 2 * size, inside, unit);

	if (!end) {
		return null;
	}

	let rest = end.high;

	for (const beside of [before?.low, after?.high]) {
		rest = beside && rest ? join(rest, beside) : rest;
	}

	return rest && {parts: parts.map((o, i) => i === index ? rest : o), shaft: end.low};
}

/** One floor around the hall. Null if that does not go with it */
function *cutFloor(sides: Side[], hall: Hall, scale: Scale, door: HouseRequest['door'] | null): Generator<void, Layout | null> {
	const {unit} = scale;
	const shell = cutHall(sides, hall, unit, door);

	if (!shell) {
		return null;
	}

	yield;

	const carved = hall.lift ? carveShaft(shell.parts, hall.lift, unit) : {parts: shell.parts, shaft: null};

	if (!carved) {
		return null;
	}

	const cutter = new Cutter(scale, getTaken(hall.flight, unit, door && getEntrance(door, unit)));
	// the largest first, from which a corridor may go on to the others
	const parts = [...carved.parts].sort((a, b) => getArea(b, 1) - getArea(a, 1));
	const served = yield* cutter.serveAll(parts, shell.hall);

	return served?.flats.length && !hasNeck(served.hall, unit) ?
		{hall: straighten(served.hall), flats: served.flats.map(straighten), stores: served.stores.map(straighten), shaft: carved.shaft} : null;
}

/** The hall alone, and what is left around it */
function cutHall(
	sides: Side[], {u, v, at, low, high, back, flight}: Hall, unit: number, door: HouseRequest['door'] | null
): {hall: Side[]; parts: Side[][]} | null {
	let hall = sides;
	const parts: Side[][] = [];

	// first across the house, so that what is behind it is as wide as the house
	for (const [n, c, isHigh] of [[v, back, true], [u, low, false], [u, high, true]] as [Point, number | null, boolean][]) {
		if (c === null) {
			continue;
		}

		const cut = chop(hall, n, c, at, unit);

		if (!cut) {
			return null;
		}

		parts.push(isHigh ? cut.high : cut.low);
		hall = isHigh ? cut.low : cut.high;
	}

	const landing = Landing * unit;
	const steps = getStrip(flight, -landing, flight.run + landing, -flight.width / 2, flight.width / 2 + landing);
	const past = getStrip(flight, 0, flight.run, -flight.width / 2, flight.width / 2 + landing + Passing * unit);
	const isAtWall = [0, 0.5, 1].every(share => getReach(hall, [
		flight.x + flight.upX * flight.run * share, flight.z + flight.upZ * flight.run * share
	], [-flight.openX, -flight.openZ]) < flight.width / 2 + Behind * unit);

	return isAtWall && isFree(steps, hall) && isFree(past, hall) && (!door || (
		!overlaps(steps, getEntrance(door, unit)) && isInRing(door.x + door.inX * unit, door.z + door.inZ * unit, getCorners(hall))
	)) ? {hall, parts} : null;
}

/** Places for the door of the lift around a hall: beside the upper end of the steps first */
function findLifts(hall: Side[], {flight}: Hall, unit: number, taken: Point[][]): Lift[] {
	const [x, z] = [flight.x + flight.upX * (flight.run + 0.5 * unit), flight.z + flight.upZ * (flight.run + 0.5 * unit)];
	const size = ShaftSize / 2 * unit;

	return hall.filter(side => side.isPartition && lengthOf(side) >= 2 * size + 0.1 * unit).flatMap(side => {
		const l = lengthOf(side);
		const [dx, dz] = [(side.bx - side.ax) / l, (side.bz - side.az) / l];

		return [size + Half * unit, l - size - Half * unit, l / 2].map((s): Lift => (
			{x: side.ax + dx * s, z: side.az + dz * s, inX: side.inX, inZ: side.inZ}
		)).filter(o => {
			const at = (along: number, out: number): Point => [o.x + dx * along + o.inX * out, o.z + dz * along + o.inZ * out];
			const front = [at(-size, 0.01), at(size, 0.01), at(size, 0.9 * unit), at(-size, 0.9 * unit)];

			return !taken.some(t => overlaps(t, front));
		});
	}).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 2);
}

/** Places for the hall and the steps behind the front door */
function *findHalls(ground: Side[], door: HouseRequest['door'], unit: number): Generator<Hall> {
	const v: Point = [door.inX, door.inZ];
	const u = rotate(v);
	const at: Point = [door.x + v[0] * unit, door.z + v[1] * unit];
	const [atU, atV] = [dot(door.x, door.z, u), dot(door.x, door.z, v)];
	const outer = ground[0].inset;
	const deep = getReach(ground, at, v) + unit;
	/** How far it is to the outer wall from everywhere between two depths */
	const getSpace = (way: Point, depth: number): number => Math.min(...[0.3, 0.5, 0.75, 1].map(share => (
		getReach(ground, [door.x + v[0] * depth * share, door.z + v[1] * depth * share], way)
	)));
	const place = (pu: number, pv: number): Point => [u[0] * pu + v[0] * pv, u[1] * pu + v[1] * pv];
	const shapes = [
		...HallWidths.flatMap(width => [0, null, 0.8, 1.6].map(more => ({width, depth: HallDepth + (more ?? 0), isAcross: false, isThrough: more === null}))),
		...[null, 0, 0.8].map(more => ({width: AcrossWidth, depth: AcrossDepth + (more ?? 0), isAcross: true, isThrough: more === null}))
	];

	for (const shape of shapes) {
		const {isAcross, isThrough} = shape;
		const depth = shape.depth * unit, width = shape.width * unit;

		if (deep < depth + (isAcross ? 0 : 0.05 * unit)) {
			continue;
		}

		const isLast = deep - depth < LeastRest * unit;

		if (isThrough ? !isLast && deep > (isAcross ? MostAcross : MostThrough) * unit : isLast) {
			continue;
		}

		const back = isThrough ? null : atV + depth;
		const reach = isThrough ? deep - 0.3 * unit : depth;
		const space = [getSpace([-u[0], -u[1]], reach), getSpace(u, reach)];
		const known = new Set<string>();

		for (const aside of [DoorSide * unit, width / 2, width - DoorSide * unit]) {
			// to both sides of the door: as far as wanted, or to the outer wall where too little would be left between
			const ends = [aside, width - aside].map((wanted, i) => space[i] - wanted < LeastRest * unit ? null : wanted);

			if (ends.some((end, i) => end === null && space[i] > MostTaken * unit + width / 2)) {
				continue;
			}

			// a wall nearer than wanted moves the other one
			const sizes = ends.map((end, i) => end ?? space[i]);
			const more = Math.max(0, width - sizes[0] - sizes[1]);
			const wider = ends.map((end, i) => end === null ? null : end + (i === ends.findIndex(o => o !== null) ? more : 0));
			const [low, high] = [wider[0] === null ? null : atU - wider[0], wider[1] === null ? null : atU + wider[1]];
			const edges = [low ?? atU - space[0], high ?? atU + space[1]];
			const key = [low, high].map(o => o === null ? '' : o.toFixed(2)).join();

			if (edges[1] - edges[0] < width - 0.01 || known.has(key)) {
				continue;
			}

			known.add(key);

			const insets = [low === null ? outer : Half * unit, high === null ? outer : Half * unit];
			const half = (StairWidth / 2 + 0.005) * unit;

			for (const side of [0, 1]) {
				const way = side ? -1 : 1;
				const flat = {width: StairWidth * unit, run: StairRun * unit, bottom: 0, top: 0};
				const foot = edges[side] + way * (insets[side] + (Landing + 0.1) * unit);
				// a wall that is not quite square to the door is nearer at one end of the steps
				const wall = !isAcross ? 0 : isThrough ?
					Math.min(...[-Landing, 0, StairRun, StairRun + Landing].map(s => atV + unit + getReach(ground, place(foot + way * s * unit, atV + unit), v))) -
						outer - 0.03 * unit :
					atV + depth - Half * unit;
				const [x, z] = isAcross ? place(foot, wall - half) :
					place(edges[side] + way * (insets[side] + half), atV + FootAt * unit);
				const flight: Flight = isAcross ?
					{...flat, x, z, upX: u[0] * way, upZ: u[1] * way, openX: -v[0], openZ: -v[1]} :
					{...flat, x, z, upX: v[0], upZ: v[1], openX: u[0] * way, openZ: u[1] * way};

				yield {u, v, at, low, high, back, flight, lift: null};
			}
		}
	}
}

/** Square meters that nobody lives in, or that make flats larger than they should be */
const getLoss = (layouts: Layout[], meter: number): number => layouts.reduce((sum, {hall, flats, stores}) => (
	sum + getArea(hall, meter) + 2 * stores.reduce((all, o) => all + getArea(o, meter), 0) +
	flats.reduce((all, o) => all + Math.max(0, getArea(o, meter) - 1.5 * WantedFlat), 0)
), 0);

/** Apart from the search, or it would hold on to all that was at hand there */
const createCutter = (hall: Hall, scale: Scale): Found['cut'] => (sides, door) => cutFloor(sides, hall, scale, door);

/**
 * The place for the hall and the stairs that goes with the most floors, and of these the one that leaves the least over
 * @param storeys of the whole house
 * @param least so many floors have to go with it
 */
export default function *findWings(
	{floors, door}: HouseRequest, scale: Scale, storeys: number, least: number
): Generator<void, Found | null> {
	const {unit, meter} = scale;
	const known: {hall: Hall; outlines: Side[][]; layouts: Layout[]; score: number}[] = [];

	for (const place of findHalls(floors[0].sides, door, unit)) {
		yield;

		const outlines = floors.map(({sides}) => (
			sides.map(side => ({...side, gaps: side.gaps.filter(gap => !isBesideFlight(side, gap, place.flight))}))
		));
		const shell = cutHall(outlines[0], place, unit, door);

		if (!shell || getArea(shell.hall, unit) > MostHall) {
			continue;
		}

		const lifts = storeys >= LiftStoreys ? findLifts(shell.hall, place, unit, getTaken(place.flight, unit, getEntrance(door, unit))) : [];

		for (const lift of [...lifts, null]) {
			const hall = {...place, lift};
			const layouts: Layout[] = [];

			// two floors tell the better places from the others
			for (const level of [0, 1]) {
				const layout = yield* cutFloor(outlines[level], hall, scale, level ? null : door);

				if (!layout) {
					break;
				}

				layouts.push(layout);
			}

			if (layouts.length === 2) {
				known.push({hall, outlines, layouts, score: getLoss(layouts, meter) + (lifts.length && !lift ? 40 : 0)});
				break;
			}
		}

		if (known.length >= Compared) {
			break;
		}
	}

	let best: Found | null = null;

	for (const {hall, outlines, layouts} of known.sort((a, b) => a.score - b.score)) {
		for (const sides of outlines.slice(2)) {
			const layout = yield* cutFloor(sides, hall, scale, null);

			if (!layout) {
				break;
			}

			layouts.push(layout);
		}

		if (layouts.length >= least && layouts.length > (best?.layouts.length ?? 0)) {
			best = {
				flight: hall.flight, lift: hall.lift, layouts, sides: outlines.slice(0, layouts.length), closed: 0, cut: createCutter(hall, scale)
			};
		}

		if (layouts.length === floors.length) {
			break;
		}
	}

	return best;
}
