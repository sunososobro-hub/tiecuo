// Roads as the page knows them and what drives on them (#24). Pure numbers: no drawing. Every number here is 估, a guess.

/** Cars keep off footways, service lanes and tracks */
export const CarRoads = [
	'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link',
	'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street'
];

export interface RoadLine {
	/** x, z of the middle of the road, map units */
	points: [number, number][];
	/** Half the width of the carriageway, map units */
	half: number;
	oneway: boolean;
}

/** Flat numbers to hand over from the worker: points, half, oneway, then x and z of every point, road after road */
export function packRoads(roads: RoadLine[]): Float32Array {
	return new Float32Array(roads.flatMap(({points, half, oneway}) => [points.length, half, oneway ? 1 : 0, ...points.flat()]));
}

export function unpackRoads(data: Float32Array, offsetX: number = 0, offsetZ: number = 0): RoadLine[] {
	const roads: RoadLine[] = [];

	for (let i = 0; i < data.length;) {
		const count = data[i];
		const points = Array.from({length: count}, (_, p): [number, number] => (
			[data[i + 3 + p * 2] + offsetX, data[i + 4 + p * 2] + offsetZ]
		));
		roads.push({points, half: data[i + 1], oneway: data[i + 2] === 1});
		i += 3 + count * 2;
	}

	return roads;
}

/** True on the carriageway: people do not stroll there */
export function isOnRoad(roads: RoadLine[], x: number, z: number): boolean {
	return roads.some(({points, half}) => points.some(([bx, bz], i) => {
		if (i === 0) {
			return false;
		}

		const [ax, az] = points[i - 1];
		const [dx, dz] = [bx - ax, bz - az];
		const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

		return Math.hypot(ax + dx * t - x, az + dz * t - z) < half;
	}));
}

export const CarColors = 5;
export const ScooterKinds = 6;
/** 估：一條車道每隔多遠一輛，公尺；每輛車是機車的機率 */
const Spacing = 32;
const ScooterShare = 0.55;
/** 估：公尺每秒 */
const Speed = 8;
/** 前面這麼近有人或車就停，公尺 */
const StopGap = 7;
/** 爆發後還留在路邊的車佔幾成 */
const LeftShare = 0.4;

export interface Vehicle {
	/** 'car' of one of `CarColors` paints, or a scooter in one of `ScooterKinds` */
	type: 'car' | 'scooter';
	color: number;
	/** Whoever is on the scooter: a number, the same person as long as the road is loaded */
	rider: number;
	/** Metres run along its lane */
	s: number;
	forward: boolean;
	/** Stays at the kerb after the outbreak, askew by this much */
	left: boolean;
	askew: number;
}

export interface Lane {
	road: RoadLine;
	/** Metres */
	length: number;
	vehicles: Vehicle[];
}

export interface Placed {
	x: number;
	z: number;
	heading: number;
}

const getLength = (points: [number, number][], scale: number): number => points.reduce(
	(sum, [x, z], i) => i === 0 ? 0 : sum + Math.hypot(x - points[i - 1][0], z - points[i - 1][1]) / scale, 0
);

/** The same road always gets the same vehicles */
export function createLane(road: RoadLine, scale: number): Lane {
	let seed = Math.abs(Math.floor(road.points[0][0] * 7 + road.points[0][1] * 13 + road.points.length)) % 2147483646 + 1;
	const random = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
	// the first numbers of near seeds are near too
	random();
	random();

	const length = getLength(road.points, scale);
	const vehicles: Vehicle[] = [];

	for (const forward of road.oneway ? [true] : [true, false]) {
		const phase = random() * Spacing;

		for (let s = phase; s < length; s += Spacing) {
			const scooter = random() < ScooterShare;
			vehicles.push({
				type: scooter ? 'scooter' : 'car',
				color: Math.floor(random() * (scooter ? ScooterKinds : CarColors)),
				rider: vehicles.length * 5 + Math.floor(phase),
				s, forward,
				left: random() < LeftShare,
				askew: (random() - 0.5) * 0.7
			});
		}
	}

	return {road, length, vehicles};
}

/** Where a vehicle is. Traffic keeps to the right; the ones left behind stand at the kerb */
export function place({road, length}: Lane, {s, forward, askew}: Vehicle, scale: number, parked: boolean): Placed {
	const {points, half} = road;
	let rest = forward ? s : length - s;

	for (let i = 1; i < points.length; i++) {
		const [ax, az] = points[i - 1];
		const [bx, bz] = points[i];
		const size = Math.hypot(bx - ax, bz - az) / scale;

		if (rest > size && i < points.length - 1) {
			rest -= size;
			continue;
		}

		const t = size > 0 ? Math.min(1, rest / size) : 0;
		const sign = forward ? 1 : -1;
		const heading = Math.atan2((bx - ax) * sign, (bz - az) * sign);
		const aside = parked ? Math.max(half / 2, half - scale) : half / 2;

		// with x east and z south, the right of somebody heading h is (-cos h, sin h)
		return {
			x: ax + (bx - ax) * t - Math.cos(heading) * aside,
			z: az + (bz - az) * t + Math.sin(heading) * aside,
			heading: heading + (parked ? askew : 0)
		};
	}

	return {x: points[0][0], z: points[0][1], heading: 0};
}

/** Drives everything on a lane. A vehicle waits for whoever stands before it, and the ones behind wait for it */
export function drive(lane: Lane, seconds: number, scale: number, person: {x: number; z: number} | null): void {
	for (const vehicle of lane.vehicles) {
		const {x, z, heading} = place(lane, vehicle, scale, false);
		const [dx, dz] = person ? [(person.x - x) / scale, (person.z - z) / scale] : [Infinity, Infinity];
		const ahead = dx * Math.sin(heading) + dz * Math.cos(heading);
		const aside = Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading));
		const blocked = person !== null && ahead > 0 && ahead < StopGap && aside < 1.5 ||
			lane.vehicles.some(other => other !== vehicle && other.forward === vehicle.forward &&
				other.s > vehicle.s && other.s - vehicle.s < StopGap);

		if (!blocked) {
			vehicle.s += Speed * seconds;

			if (vehicle.s >= lane.length) {
				vehicle.s -= lane.length;
			}
		}
	}
}
