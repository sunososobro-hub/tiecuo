import {
	Flight, FlightThickness, getFlightHeight, getCorners, House, isInRing, RailHeight, StairWidth, Storey
} from "./housePlan";

// What one bumps into and stands on inside a planned house (housePlan.ts)

export interface HouseLine {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	bottom: number;
	top: number;
	/** Only in the way of feet that are this high or higher, and no higher than that */
	from?: number;
	to?: number;
}

/** A person is wider for the walls than to look at: this much is given back beside the steps and in doorways, or one gets stuck in them. Meters */
export const StepsSlack = 0.18;
const [FloorSlack, JambSlack] = [0.05, 0.12];
/** The side of a flight is cut into this many pieces, as a wall here is as high at one end as at the other */
const FlightPieces = 9;
/** Lower than this below the steps nobody walks, in meters */
const Headroom = 1.9;

function getFlightLines({x, z, upX, upZ, openX, openZ, width, run, bottom, top}: Flight, unit: number, isLowest: boolean): HouseLine[] {
	const at = (along: number, across: number): [number, number] => [x + upX * along + openX * across, z + upZ * along + openZ * across];
	const line = (a: [number, number], b: [number, number], low: number, high: number): HouseLine => (
		{ax: a[0], az: a[1], bx: b[0], bz: b[1], bottom: low, top: high}
	);
	const rise = top - bottom;
	const half = width / 2;
	const pieces = Array.from({length: FlightPieces}, (_, i) => i);
	const [outer, beside] = [half + StepsSlack * unit, half + FloorSlack * unit];
	const lines = pieces.flatMap(i => {
		const [from, to] = [i / FlightPieces, (i + 1) / FlightPieces];
		const [low, high] = [bottom + rise * from, bottom + rise * to];
		const rail = high + RailHeight * unit;
		const under = low - FlightThickness * unit;
		const pair = [{...line(at(run * from, outer), at(run * to, outer), low, rail), from: low - 0.5 * unit, to: high + 0.6 * unit}];

		return isLowest && under < bottom + Headroom * unit ?
			[...pair, {...line(at(run * from, beside), at(run * to, beside), bottom, rail), to: bottom + 0.05 * unit}] :
			pair;
	});
	// Across the lowest flight, for whoever comes from below its high end. Walking on the steps one is above it. Under the
	// others is the hole of the flight before
	const back = (Headroom + FlightThickness) * unit / rise * run;

	return isLowest ? [...lines, {...line(at(back, -half), at(back, half), bottom, bottom + unit), to: bottom + 0.05 * unit}] : lines;
}

/** Map units, from the eyes or the feet to the floor: the storey one is on, the one below and the one above */
const StoreyReach = 5.2;

/** Is this floor wanted by somebody at this height? All floors of a house are, but those of a block of flats have many rooms each (#1189) */
export const isStoreyNear = ({flats, floorHeight}: Pick<Storey, 'flats' | 'floorHeight'>, y: number, more: number = 0): boolean => (
	!flats || Math.abs(floorHeight - y) < StoreyReach + more
);

const getFlightsTo = ({flights, unit}: House, level: number): HouseLine[] => (
	level > 0 && flights[level - 1] ? getFlightLines(flights[level - 1], unit, level === 1) : []
);

/** The rails around the hole that the steps come through */
function getRails({storeys, flights, unit}: House, level: number): HouseLine[] {
	const {hole, floorHeight} = storeys[level];

	if (!hole) {
		return [];
	}

	// The corners go: wall side of the foot, wall side of the top, open side of the top, open side of the foot
	const [a, , c, d] = hole;
	const rail = {bottom: floorHeight, top: floorHeight + RailHeight * unit, from: floorHeight - 0.05 * unit};

	return [
		{ax: c[0], az: c[1], bx: d[0], bz: d[1], ...rail},
		...flights[level] ? [] : [{ax: a[0], az: a[1], bx: d[0], bz: d[1], ...rail}]
	];
}

/** The steps that come up to this floor, and the rails where they do. Both are known without its rooms */
export const getStepLines = (house: House, level: number): HouseLine[] => [...getFlightsTo(house, level), ...getRails(house, level)];

/** The inside walls of this floor */
export function getWallLines({storeys, unit}: House, level: number): HouseLine[] {
	const {sides, partitions, floorHeight, ceilingHeight} = storeys[level];
	const lines: HouseLine[] = [];

	for (const {ax, az, bx, bz, from, to, lintel, isSolid} of partitions) {
		const l = Math.hypot(bx - ax, bz - az);
		const at = (s: number): [number, number] => [ax + (bx - ax) * s / l, az + (bz - az) * s / l];

		for (const [p, q, bottom] of isSolid ? [[0, l, floorHeight]] : [
			[0, from - JambSlack * unit, floorHeight], [to + JambSlack * unit, l, floorHeight], [from, to, lintel]
		]) {
			const [a, b] = [at(p), at(q)];

			lines.push({ax: a[0], az: a[1], bx: b[0], bz: b[1], bottom, top: ceilingHeight});
		}
	}

	// The walls of a map building go all the way up already
	for (const {ax, az, bx, bz, inset} of level > 0 ? sides : []) {
		if (inset < 0.01) {
			lines.push({ax, az, bx, bz, bottom: floorHeight, top: ceilingHeight});
		}
	}

	return lines;
}

export const getHouseLines = (house: House): HouseLine[] => [
	...house.storeys.flatMap((_, level) => getFlightsTo(house, level)),
	...house.storeys.flatMap((_, level) => [...getWallLines(house, level), ...getRails(house, level)])
];

/**
 * In the walls as one sees them, or this near to them. The walls of a map building are walked against at their outside line
 * (`inset` is how far inside of it they are drawn), so a camera kept off that line alone stood in the plaster (#1189)
 */
export function isInSeenWall({storeys}: House, x: number, z: number, y: number, radius: number): boolean {
	return storeys.some(({rooms, floorHeight, ceilingHeight}) => (
		y > floorHeight - radius && y < ceilingHeight + radius && rooms.some(sides => sides.some(({ax, az, bx, bz, inX, inZ, inset, gaps}) => {
			const reach = inset + radius;

			// most walls are ruled out here: this is asked some hundred times a frame
			if (inset < 0.01 || Math.abs((x - ax) * inX + (z - az) * inZ) >= reach) {
				return false;
			}

			const along = (x - ax) * inZ - (z - az) * inX;

			if (along < -reach || along > Math.hypot(bx - ax, bz - az) + reach) {
				return false;
			}

			// a doorway is open up to its top, less the room to its posts
			return !gaps.some(({kind, from, to, top}) => kind === 'door' && along > from + radius && along < to - radius && y < top - radius);
		}))
	));
}

const isNear = ({bounds: [x0, x1, z0, z1]}: House, x: number, z: number): boolean => x >= x0 && x <= x1 && z >= z0 && z <= z1;

/** Over or under any of its floors */
export const isInFootprint = (house: House, x: number, z: number): boolean => (
	isNear(house, x, z) && house.storeys.some(({sides}) => isInRing(x, z, getCorners(sides)))
);

/** The floors and steps over and under the point, no farther than `reach` from the height `y` */
export function getStandingHeights(house: House, x: number, z: number, y: number = 0, reach: number = Infinity): number[] {
	if (!isNear(house, x, z)) {
		return [];
	}

	const {storeys, flights, unit} = house;
	const heights = storeys.filter(({sides, hole, floorHeight}, level) => (
		level > 0 && Math.abs(floorHeight - y) < reach && isInRing(x, z, getCorners(sides)) && !isInRing(x, z, hole)
	)).map(o => o.floorHeight);

	for (const flight of flights) {
		const height = getFlightHeight(flight, x, z, StepsSlack * unit, StairWidth * unit * 0.3);

		if (height !== null && Math.abs(height - y) < reach) {
			heights.push(height);
		}
	}

	return heights;
}

/** Rise for each step forward, for somebody on a flight who looks this way */
export function getSlope({flights, unit}: House, x: number, z: number, feet: number, yaw: number): number {
	const flight = flights.find(o => {
		const height = getFlightHeight(o, x, z, StepsSlack * unit, StairWidth * unit * 0.3);

		return height !== null && Math.abs(height - feet) < 0.6 * unit;
	});

	return flight ? (flight.top - flight.bottom) / flight.run * (flight.upX * Math.cos(yaw) + flight.upZ * Math.sin(yaw)) : 0;
}

export const isInHouse = (house: House, x: number, z: number, y: number): boolean => isNear(house, x, z) && house.storeys.some((
	{sides, floorHeight, ceilingHeight}, i, storeys
) => (
	y > floorHeight - 0.5 && y < (storeys[i + 1]?.floorHeight ?? ceilingHeight) && isInRing(x, z, getCorners(sides))
));

/** Is the point in a floor, a ceiling or the steps, or nearer to one than `radius`? */
export function isInSlab({storeys, flights, unit}: House, x: number, z: number, y: number, radius: number): boolean {
	for (const [level, {sides, hole, floorHeight, ceilingHeight}] of storeys.entries()) {
		const below = storeys[level - 1];
		const above = storeys[level + 1];

		if (y < floorHeight + radius && y > (below ? below.ceilingHeight : -Infinity) - radius &&
			isInRing(x, z, getCorners(sides)) && !(hole && isInRing(x, z, hole))) {
			return true;
		}

		if (!above && y > ceilingHeight - radius && isInRing(x, z, getCorners(sides))) {
			return true;
		}
	}

	return flights.some(flight => {
		const height = getFlightHeight(flight, x, z);

		return height !== null && y < height + radius && y > height - FlightThickness * unit - radius;
	});
}
