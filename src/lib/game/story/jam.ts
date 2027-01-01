// The cars of those who flee (#1148, W6): nose to tail on one side of the wide roads, all the same way, and left there later on.
// What stands like that is in the way of everybody. Pure numbers
import {CarKinds, pickCarKind} from "../cars";
import type {Footprint} from "../footprint";
import {share} from "../ledger";
import {Lane, placeCar, Vehicle} from "../traffic";
import type {Waiting} from "./fuelLine";
import type {TownNumbers} from "./town";

/** Half the width of a road on which one line of cars leaves room to drive past, metres */
const WideFrom = 2.9;
const LongFrom = 30;

/** The same road every time, whichever of its tiles it came with */
export const getRoadKey = ({road: {points}}: Lane): string => [points[0], points[points.length - 1]].map(([x, z]) => `${Math.round(x)},${Math.round(z)}`).join(' ');

const isWide = ({road, length}: Lane, scale: number): boolean => !road.isBridge && road.half / scale >= WideFrom && length > LongFrom;

/** The line on one road, or none: always the same ones. They all go south, away from the airport */
function planLine(lane: Lane, {jam}: TownNumbers, seed: number, scale: number): Waiting[] {
	const key = getRoadKey(lane);

	if (!isWide(lane, scale) || share(`${seed} ${key} jam`) >= jam.roads) {
		return [];
	}

	const {points, oneway, rank} = lane.road;
	// x is north
	const forward = oneway || points[points.length - 1][0] < points[0][0];
	const line: Waiting[] = [];

	for (let i = 0, front = lane.length - 5; front > 8; i++) {
		const draw = (what: string): number => share(`${seed} ${key} ${i} ${what}`);
		const kind = pickCarKind(rank, draw('kind'), false);
		const {length, paints} = CarKinds[kind];
		const vehicle: Vehicle = {
			type: 'car', kind, paint: Math.floor(draw('paint') * paints.length), rider: 0, length, s: front - length / 2, forward, left: true, askew: (draw('askew') - 0.5) * 0.16
		};

		line.push({vehicle, ...placeCar(lane, vehicle, scale, false)});
		front -= length + ((i + 1) % jam.rowOf === 0 ? jam.hole : jam.gap * (0.6 + draw('gap') * 0.8));
	}

	return line;
}

/**
 * Those nearest to the player of all the lines around
 * @param known the lines so far by their road: each is made once
 */
export function planJam(
	lanes: readonly Lane[], town: TownNumbers, seed: number, {x, z}: {x: number; z: number}, scale: number, most: number, known: Map<string, Waiting[]> = new Map()
): Waiting[] {
	const away = (at: {x: number; z: number}): number => Math.hypot(at.x - x, at.z - z);
	const getLine = (lane: Lane): Waiting[] => {
		const key = getRoadKey(lane);

		if (!known.has(key)) {
			known.set(key, planLine(lane, town, seed, scale));
		}

		return known.get(key);
	};

	return lanes.flatMap(getLine).sort((a, b) => away(a) - away(b)).slice(0, most);
}

/** Out of whatever stands there, the nearest way. Whoever is in none of them stays where they are */
export function pushOutOf(cars: readonly Footprint[], x: number, z: number, radius: number, scale: number): {x: number; z: number} {
	let at = {x, z};

	for (const car of cars) {
		const [dx, dz] = [(at.x - car.x) / scale, (at.z - car.z) / scale];
		const [sin, cos] = [Math.sin(car.heading), Math.cos(car.heading)];
		const [ahead, aside] = [dx * sin + dz * cos, dx * cos - dz * sin];
		const long = car.length / 2 + radius - Math.abs(ahead);
		const wide = car.width / 2 + radius - Math.abs(aside);

		if (long <= 0 || wide <= 0) {
			continue;
		}

		const [a, b] = wide <= long ? [ahead, aside + Math.sign(aside || 1) * wide] : [ahead + Math.sign(ahead || 1) * long, aside];
		at = {x: car.x + (sin * a + cos * b) * scale, z: car.z + (cos * a - sin * b) * scale};
	}

	return at;
}

/**
 * A step of somebody on foot past what stands in the road. Between it and a wall where there is no room for them they stay
 * where they were, and one who is in it already, because it came later, gets out
 * @param push out of the walls
 */
export function goRound(
	cars: readonly Footprint[], from: {x: number; z: number}, to: {x: number; z: number}, radius: number, scale: number,
	push: (x: number, z: number) => {x: number; z: number}
): {x: number; z: number} {
	const isIn = ({x, z}: {x: number; z: number}): boolean => {
		const out = pushOutOf(cars, x, z, radius - 0.01, scale);

		return Math.hypot(out.x - x, out.z - z) > 1e-6 * scale;
	};

	if (!isIn(to)) {
		return to;
	}

	// twice: out of one may be into the next
	let at = pushOutOf(cars, to.x, to.z, radius, scale);
	at = push(at.x, at.z);

	if (isIn(at)) {
		at = pushOutOf(cars, at.x, at.z, radius, scale);
		at = push(at.x, at.z);
	}

	return isIn(at) && !isIn(from) ? {x: from.x, z: from.z} : at;
}
