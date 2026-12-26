/** Traffic lights where OpenStreetMap has `highway=traffic_signals` (issue #212). All sizes are in meters */

type Point = [number, number];

export interface SignalRoad {
	points: Point[];
	halfWidth: number;
	/** Cars drive here: nothing stands on it. Sidewalks and paths are fine */
	isRoadway: boolean;
	pathClass?: string;
	/** 1: traffic runs only along the points, -1: only against them */
	oneway?: number;
}

export interface TrafficLight {
	x: number;
	z: number;
	/** The lamps face this way (towards the traffic coming), the arm reaches over the lane on their left as drivers see it */
	rotation: number;
}

/** Traffic on these gets lights. Not the driveways (`service`), and nothing on a motorway */
const SignalClasses = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street']
	.flatMap(name => [name, `${name}_link`]));
/** Roads further than this from every signal are left out */
const Reach = 120;
/** A signal this near a road belongs to it */
const OnRoad = 2;
/** Points this close are one: the map tiles leave out points on straight lines, also where a side road ends */
const Touching = 0.3;
/** A signal drawn on the way to a junction, at the stop line, belongs to that junction */
const StopLine = 45;
/** Junctions with signals this close are one: the corners of a crossing of divided roads */
const Corner = 30;
/** The same across the middle of a divided road, of which often only one side is marked */
const Median = 45;
/** One pedestrian crossing often has a signal for each direction, on both sides of it */
const Crosswalk = 16;
/** The direction of a road is measured over this much of it */
const Heading = 12;
/** From the kerb to the pole */
const KerbGap = 0.5;
/** Two poles this close and facing about the same way are one */
const Same = 6;

interface Edge {
	to: Node;
	road: SignalRoad;
	/** 1 along the points of the road, -1 against them */
	sense: number;
}

interface Node {
	x: number;
	z: number;
	edges: Edge[];
}

/** A road that leaves a junction */
interface Arm {
	node: Node;
	/** Unit direction away from the junction */
	dx: number;
	dz: number;
	road: SignalRoad;
	isEntering: boolean;
	isLeaving: boolean;
}

interface Walk {
	/** The next junction or the end of the road, null when it is further than asked */
	end: Node | null;
	/** The plain nodes on the way */
	passed: Node[];
	length: number;
	dx: number;
	dz: number;
}

/** The nearest place on a line, how far along it (0 to 1) and how far away */
function project(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): {x: number; z: number; t: number; distance: number} {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return {x: ax + dx * t, z: az + dz * t, t, distance: Math.hypot(x - ax - dx * t, z - az - dz * t)};
}

const getKey = (x: number, z: number): string => `${Math.round(x * 10)},${Math.round(z * 10)}`;

/** The roads as nodes and edges, split where another road or a signal touches them. `signals` come back as nodes */
function getGraph(signals: Point[], roads: SignalRoad[]): Set<Node> {
	const nodes = new Map<string, Node>();
	const marked = new Set<Node>();
	const getNode = ([x, z]: Point): Node => {
		const key = getKey(x, z);

		if (!nodes.has(key)) {
			nodes.set(key, {x, z, edges: []});
		}

		return nodes.get(key);
	};
	const connect = (a: Node, b: Node, road: SignalRoad, sense: number): void => {
		if (a !== b && !a.edges.some(edge => edge.to === b)) {
			a.edges.push({to: b, road, sense});
		}
	};
	const segments = roads.flatMap(road => road.points.slice(1).map((b, i) => ({a: road.points[i], b, road})));
	const joints: Point[] = roads.flatMap(({points}) => points);
	const lamps: Point[] = [];

	for (const [x, z] of signals) {
		let nearest: {x: number; z: number; distance: number} = null;

		for (const {a, b} of segments) {
			const place = project(x, z, a, b);

			if (place.distance < Math.min(OnRoad, nearest?.distance ?? Infinity)) {
				nearest = place;
			}
		}

		if (nearest) {
			const joint = joints.find(([px, pz]) => Math.hypot(px - nearest.x, pz - nearest.z) < 1);

			lamps.push(joint ?? [nearest.x, nearest.z]);
		}
	}

	joints.push(...lamps);

	for (const {a, b, road} of segments) {
		const [minX, maxX] = [Math.min(a[0], b[0]) - Touching, Math.max(a[0], b[0]) + Touching];
		const [minZ, maxZ] = [Math.min(a[1], b[1]) - Touching, Math.max(a[1], b[1]) + Touching];
		const cuts = joints
			.filter(([x, z]) => x > minX && x < maxX && z > minZ && z < maxZ)
			.map(point => ({point, ...project(point[0], point[1], a, b)}))
			.filter(({distance}) => distance < Touching)
			.sort((p, q) => p.t - q.t)
			.map(({point}) => getNode(point));
		const line = [getNode(a), ...cuts, getNode(b)].filter((node, i, all) => all.indexOf(node) === i);

		for (let i = 1; i < line.length; i++) {
			connect(line[i - 1], line[i], road, 1);
			connect(line[i], line[i - 1], road, -1);
		}
	}

	lamps.forEach(point => marked.add(getNode(point)));

	return marked;
}

/** Along an edge and on through plain nodes until the next junction or the end of the road */
function walk(from: Node, edge: Edge, limit: number): Walk {
	let [previous, node] = [from, edge.to];
	let length = Math.hypot(node.x - from.x, node.z - from.z);
	let ahead = node;
	const passed: Node[] = [];

	while (node.edges.length === 2 && length < Math.max(limit, Heading)) {
		const next = node.edges.find(({to}) => to !== previous).to;

		if (next === from) {
			break;
		}

		if (length <= limit) {
			passed.push(node);
		}

		length += Math.hypot(next.x - node.x, next.z - node.z);
		[previous, node] = [node, next];

		if (Math.hypot(ahead.x - from.x, ahead.z - from.z) < Heading) {
			ahead = node;
		}
	}

	const reach = Math.hypot(ahead.x - from.x, ahead.z - from.z) || 1;

	return {
		end: length <= limit && node.edges.length !== 2 ? node : null,
		passed,
		length,
		dx: (ahead.x - from.x) / reach,
		dz: (ahead.z - from.z) / reach
	};
}

const isLeaving = ({road, sense}: Edge): boolean => !road.oneway || road.oneway === sense;
const isEntering = ({road, sense}: Edge): boolean => !road.oneway || road.oneway !== sense;

/** Two sides of a divided road: one-way traffic in opposite directions, side by side */
function isAcrossMedian(a: Node, b: Node): boolean {
	const length = Math.hypot(b.x - a.x, b.z - a.z);
	const getFlows = (node: Node): Point[] => node.edges.filter(({road}) => road.oneway).map(edge => {
		const {dx, dz} = walk(node, edge, Heading);

		return isLeaving(edge) ? [dx, dz] : [-dx, -dz];
	});

	return getFlows(a).some(([px, pz]) => Math.abs(px * (b.x - a.x) + pz * (b.z - a.z)) < length * 0.5 &&
		getFlows(b).some(([qx, qz]) => px * qx + pz * qz < -0.8));
}

/** Nodes that share their lights: a junction with the others that make up the same crossing */
function getJunctions(signals: Set<Node>): Set<Node>[] {
	const lit = new Set<Node>();
	const junctions: Set<Node>[] = [];
	const alone = new Set<Node>();

	for (const signal of signals) {
		if (signal.edges.length > 2) {
			lit.add(signal);
			continue;
		}

		// At a stop line. Where nothing follows it is a pedestrian crossing, with lights of its own
		const ahead = signal.edges
			.filter(isLeaving)
			.map(edge => walk(signal, edge, StopLine))
			.filter(({end}) => end && end.edges.length > 2)
			.sort((a, b) => a.length - b.length)[0];

		if (ahead) {
			lit.add(ahead.end);
		} else {
			alone.add(signal);
		}
	}

	for (const signal of alone) {
		const pair = new Set([signal]);

		for (const node of pair) {
			alone.delete(node);
			node.edges.flatMap(edge => walk(node, edge, Crosswalk).passed)
				.filter(other => alone.has(other))
				.forEach(other => pair.add(other));
		}

		junctions.push(pair);
	}

	const done = new Set<Node>();

	for (const start of lit) {
		if (done.has(start)) {
			continue;
		}

		const junction = new Set([start]);

		// Grows while it is read
		for (const node of junction) {
			done.add(node);

			for (const edge of node.edges) {
				const {end, length} = walk(node, edge, Median);

				if (end && end.edges.length > 2 && (lit.has(end) && length < Corner || isAcrossMedian(node, end))) {
					junction.add(end);
				}
			}
		}

		junctions.push(junction);
	}

	return junctions;
}

function getArms(junction: Set<Node>): Arm[] {
	return Array.from(junction).flatMap(node => node.edges.flatMap(edge => {
		const {end, passed, length, dx, dz} = walk(node, edge, Median);

		if (junction.has(end) || passed.some(other => junction.has(other)) || length < OnRoad) {
			return [];
		}

		return [{node, dx, dz, road: edge.road, isEntering: isEntering(edge), isLeaving: isLeaving(edge)}];
	}));
}

/** Half the width of what crosses the way through a node */
function getCrossing(node: Node, tx: number, tz: number): number {
	return Math.max(0, ...node.edges
		.filter(({to}) => Math.abs((to.x - node.x) * tx + (to.z - node.z) * tz) < Math.hypot(to.x - node.x, to.z - node.z) * 0.8)
		.map(({road}) => road.halfWidth));
}

/**
 * One pole for each way traffic reaches a crossing with signals. It stands on the far side of the whole crossing, where
 * the driver looks for it, on the right as in Taiwan, and never on a roadway, in a wall or in the middle of the crossing.
 * `isBlocked` says no to places that are taken. `size` is the side of the tile: a pole belongs to the tile in which its
 * traffic reaches the crossing.
 */
export default function getTrafficLights(
	signals: Point[], roads: SignalRoad[], isBlocked: (x: number, z: number) => boolean, size: number
): TrafficLight[] {
	const near = signals.length === 0 ? [] : roads.filter(({isRoadway, points}) => isRoadway && points.slice(1).some(
		(b, i) => signals.some(([x, z]) => project(x, z, points[i], b).distance < Reach)
	));
	const lights: (TrafficLight & {fx: number; fz: number})[] = [];
	const isFree = (x: number, z: number): boolean => !isBlocked(x, z) && !near.some(({points, halfWidth}) => points.slice(1).some(
		(b, i) => project(x, z, points[i], b).distance < halfWidth + KerbGap - 0.05
	));

	for (const junction of getJunctions(getGraph(signals, near.filter(({pathClass}) => SignalClasses.has(pathClass))))) {
		const arms = getArms(junction);

		for (const arm of arms) {
			const {node, road} = arm;

			if (!arm.isEntering || node.x < 0 || node.z < 0 || node.x >= size || node.z >= size) {
				continue;
			}

			// The way the traffic drives, and what is left and right of it
			const [tx, tz] = [-arm.dx, -arm.dz];
			const getAside = ({x, z}: Node): number => (x - node.x) * -tz + (z - node.z) * tx;
			const getAhead = ({x, z}: Node): number => (x - node.x) * tx + (z - node.z) * tz;
			// Where it drives on, on the other side
			const exit = arms
				.filter(other => other !== arm && other.isLeaving && other.dx * tx + other.dz * tz > 0.7 && Math.abs(getAside(other.node)) < 25)
				.sort((a, b) => getAhead(b.node) - getAhead(a.node) || Math.abs(getAside(a.node)) - Math.abs(getAside(b.node)))[0];
			const places: Point[] = [];
			const addPlaces = ({x, z}: Node, dx: number, dz: number, ahead: number[], aside: number[]): void => {
				// Rather further along the kerb than away from it: the arm has to reach the lane
				const getCost = ([a, b]: Point): number => Math.abs(a - ahead[0]) + Math.abs(b - aside[0]) * 2.5;

				places.push(...ahead.flatMap(a => aside.map((b): Point => [a, b]))
					.sort((p, q) => getCost(p) - getCost(q))
					.map(([a, b]): Point => [x + dx * a - dz * b, z + dz * a + dx * b]));
			};

			if (exit) {
				const start = getCrossing(exit.node, exit.dx, exit.dz) + 1;
				const kerb = exit.road.halfWidth + KerbGap;

				addPlaces(exit.node, exit.dx, exit.dz, [0, 1, 2, 3, 5, 8].map(more => start + more), [kerb, kerb + 1, kerb + 2]);
			} else {
				// The road ends here: straight ahead, against the far kerb
				const far = Array.from(junction).filter(other => Math.abs(getAside(other)) < 10)
					.sort((a, b) => getAhead(b) - getAhead(a))[0];
				const start = getCrossing(far, tx, tz) + 1;
				const kerb = road.halfWidth + KerbGap;

				addPlaces(far, tx, tz, [start, start + 1.5], [0, 1, 2, 3, -1, -2, -3, -4].map(more => kerb + more));
			}

			// No room over there: beside the stop line
			const stop = getCrossing(node, tx, tz) + 1.5;
			const kerb = road.halfWidth + KerbGap;
			addPlaces(node, tx, tz, [stop, stop + 1, stop + 2, stop + 4, stop + 7].map(back => -back), [kerb, kerb + 1, kerb + 2]);

			const place = places.find(([x, z]) => isFree(x, z));

			if (place && !lights.some(o => Math.hypot(o.x - place[0], o.z - place[1]) < Same && o.fx * -tx + o.fz * -tz > 0.7)) {
				lights.push({x: place[0], z: place[1], rotation: Math.atan2(-tx, -tz), fx: -tx, fz: -tz});
			}
		}
	}

	return lights.map(({x, z, rotation}) => ({x, z, rotation}));
}

/** Nothing grows into the arm, or right in front of the lamps */
export function hidesTrafficLight({x, z}: {x: number; z: number}, lights: TrafficLight[]): boolean {
	return lights.some(light => {
		const [fx, fz] = [Math.sin(light.rotation), Math.cos(light.rotation)];
		const [ahead, left] = [(x - light.x) * fx + (z - light.z) * fz, (x - light.x) * -fz + (z - light.z) * fx];

		return ahead > -3 && ahead < 12 && Math.abs(left) < 5;
	});
}
