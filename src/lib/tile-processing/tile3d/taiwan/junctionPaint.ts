import {Arm, canEnter, canLeave, getArmPath, getNextNode, Point, RoadNode} from "~/lib/tile-processing/tile3d/taiwan/roadNetwork";

/**
 * White paint where roads meet, by the Taiwanese rules (issue #197): crossings, stop lines, the box in which scooters
 * wait before the cars, and arrows that say where a lane may go. All sizes are in meters.
 */

/** A strip along a line, or an outline to fill */
export interface Paint {
	points: Point[];
	/** Null for an outline */
	width: number | null;
}

export interface ArmPaint {
	/** Meters from the node to where the lane lines begin */
	end: number;
}

interface Exits {
	left: boolean;
	ahead: boolean;
	right: boolean;
}

interface Box {
	x: number;
	z: number;
	dx: number;
	dz: number;
	along: number;
	across: number;
}

const BarLength = 3;
const BarWidth = 0.4;
const BarStep = 0.9;
const BarEdgeGap = 0.3;
/** Bars go on beyond the lanes where the corner opens, up to this far */
const MaxFlare = 3;
/** From the edge of the crossing road to the bars. More where the corners are wide */
const BigSetback = 3;
const SmallSetback = 1;
const StopWidth = 0.4;
/** From the bars to the middle of the stop line */
const StopGap = 1.2;
const BoxDepth = 3.5;
const BoxLine = 0.15;
const BoxRearLine = 0.2;
const ArrowLength = 5;
const ArrowGap = 6;
/** Without bars the lane lines stop this far before the junction */
const PlainGap: Record<number, number> = {3: 4, 2: 2};
/** Further from the node than this the road is no longer an approach but lies beside another one */
const MaxNear = 24;
const MaxBend = 0.35;
/** Two junctions with less than this between them are one: no room for a stop line */
export const MinLink = 18;
/** Of a short road between two junctions, what the other one needs */
const FarSide = 8;
/** The tile next door paints the same, so what crosses the border is whole */
const Overhang = 40;

const Straight = 0.77;

/** A scooter from the side as it is painted on the road, one unit wide; the head up */
const Scooter: {line: Point[]; width: number}[] = [
	...[-0.42, 0.42].map(middle => ({
		line: Array.from({length: 11}, (_, i): Point => [middle + 0.2 * Math.cos(i * Math.PI / 5), 0.2 + 0.2 * Math.sin(i * Math.PI / 5)]),
		width: 0.09
	})),
	{line: [[-0.42, 0.24], [-0.36, 0.46], [-0.02, 0.44], [0.02, 0.24], [0.22, 0.24], [0.34, 0.8], [0.2, 0.86]], width: 0.1},
	{line: [[-0.5, 0.56], [-0.04, 0.56]], width: 0.12}
];
const ScooterWidth = 1.1;
const ScooterLength = 2;

/** Junctions with no room between them, as one crossing */
function getCrossing(start: RoadNode, known: Map<RoadNode, Set<RoadNode>>): Set<RoadNode> {
	if (known.has(start)) {
		return known.get(start);
	}

	const crossing = new Set([start]);

	// Grows while it is read
	for (const node of crossing) {
		known.set(node, crossing);

		for (const arm of node.arms) {
			const next = arm.rank > 1 ? getNextNode(arm, 80, true) : null;

			if (next && isShortLink(arm, next)) {
				crossing.add(next.node);
			}
		}
	}

	return crossing;
}

/** Between two junctions, both of which stop the paint, with no room for a stop line */
export function isShortLink(arm: Arm, next = getNextNode(arm, 80, true)): boolean {
	return !!next && arm.node.isFull && next.node.isFull && next.distance - arm.near - (next.arm?.near ?? 0) < MinLink;
}

function getExits(arm: Arm, crossing: Set<RoadNode>): Exits {
	const exits: Exits = {left: false, ahead: false, right: false};
	const [hx, hz] = [-arm.dx, -arm.dz];

	for (const node of crossing) {
		for (const other of node.arms) {
			if (other === arm || other.rank < 2 || !canLeave(other) || isShortLink(other)) {
				continue;
			}

			const along = other.dx * hx + other.dz * hz;

			if (along > Straight) {
				exits.ahead = true;
			} else if (along > -Straight) {
				exits[other.dx * -hz + other.dz * hx > 0 ? 'right' : 'left'] = true;
			}
		}
	}

	return exits;
}

/** Outlines of an arrow, [to the right, ahead], from the end of its shaft */
export function getArrow({left, ahead, right}: Exits): Point[][] {
	const half = 0.09;
	const outlines: Point[][] = [];
	const turnAt = ahead ? 2 : 3.2;

	outlines.push([[-half, 0], [half, 0], [half, ahead ? 3.2 : turnAt + half], [-half, ahead ? 3.2 : turnAt + half]]);

	if (ahead) {
		outlines.push([[-0.35, 3.1], [0.35, 3.1], [0, ArrowLength]]);
	}

	for (const side of [left ? -1 : 0, right ? 1 : 0]) {
		if (side !== 0) {
			const branch: Point[] = [[0, turnAt - 0.35], [0.5 * side, turnAt - 0.05], [0.5 * side, turnAt + 0.3], [0, turnAt]];
			const head: Point[] = [[0.45 * side, turnAt - 0.55], [0.95 * side, turnAt + 0.35], [0.45 * side, turnAt + 0.95]];

			outlines.push(...[branch, head]);
		}
	}

	return outlines;
}

/** What the lanes of an approach, from the left, are for: the outer ones turn, the ones between go on */
export function getLaneExits(lanes: number, {left, ahead, right}: Exits): Exits[] {
	return Array.from({length: lanes}, (_, i) => {
		const turnsLeft = left && i === 0;
		const turnsRight = right && i === lanes - 1;

		return {
			left: turnsLeft,
			right: turnsRight,
			// With three lanes or more the left one is for turning alone
			ahead: ahead && !(turnsLeft && lanes > 2) || !turnsLeft && !turnsRight
		};
	});
}

const getBox = ([ax, az]: Point, [bx, bz]: Point, width: number): Box => {
	const length = Math.hypot(bx - ax, bz - az);

	return {x: (ax + bx) / 2, z: (az + bz) / 2, dx: (bx - ax) / length, dz: (bz - az) / length, along: length / 2, across: width / 2};
};

export function doBoxesOverlap(p: Box, q: Box): boolean {
	return [p, q].flatMap(({dx, dz}) => [[dx, dz], [-dz, dx]]).every(([nx, nz]) => {
		const reach = [p, q].reduce((sum, box) =>
			sum + box.along * Math.abs(box.dx * nx + box.dz * nz) + box.across * Math.abs(box.dx * nz - box.dz * nx), 0);

		return Math.abs((p.x - q.x) * nx + (p.z - q.z) * nz) < reach - 1e-6;
	});
}

function getBendAway([x, z]: Point, [ax, az]: Point, [bx, bz]: Point): number {
	return Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / (Math.hypot(bx - ax, bz - az) || 1);
}

export default function getJunctionPaint(
	network: RoadNode[],
	isPaved: (x: number, z: number) => boolean,
	size: number
): {paint: Paint[]; arms: Map<Arm, ArmPaint>} {
	const paint: Paint[] = [];
	const arms = new Map<Arm, ArmPaint>();
	const crossings = new Map<RoadNode, Set<RoadNode>>();
	/** Of each crossing, so that two of them never lie over each other */
	const taken: Box[] = [];
	/** Bars beyond the lanes, when all the others have their place */
	const flares: (() => void)[] = [];

	for (const node of network) {
		if (
			node.arms.length < 3 || node.rank < 2 ||
			node.x < -Overhang || node.z < -Overhang || node.x > size + Overhang || node.z > size + Overhang
		) {
			continue;
		}

		const bigArms = node.arms.filter(({rank}) => rank === 3).length;

		for (const arm of node.arms) {
			if (arm.rank < 2 || !node.isFull && arm.rank === node.rank || isShortLink(arm)) {
				continue;
			}

			const isCrossed = arm.near < MaxNear && (node.hasSignals || node.rank === 3 && (arm.rank < 3 || bigArms > 2));
			const painted = isCrossed ? paintApproach(arm, bigArms > 2 && arm.rank === 3 ? BigSetback : SmallSetback) : null;

			arms.set(arm, {end: painted ?? arm.near + PlainGap[Math.min(arm.rank, bigArms > 2 ? 3 : 2)]});
		}
	}

	flares.forEach(add => add());

	return {paint, arms};

	/** Null where it does not fit, or how much of the arm it takes */
	function paintApproach(arm: Arm, setback: number): number | null {
		const {road, node} = arm;
		const next = getNextNode(arm, 120);
		const [incoming, outgoing] = arm.sense === 1 ? [road.lanesBackward, road.lanesForward] : [road.lanesForward, road.lanesBackward];
		const hasStop = canEnter(arm);
		const hasBox = hasStop && node.hasSignals && arm.rank === 3 && incoming > 1;
		const room = next ? next.distance - (next.arm?.near ?? 0) - 2 : 120;
		const barsAndStop = BarLength + (hasStop ? StopGap + StopWidth / 2 : 0.3);
		let start = arm.near + setback;
		let line: Point[] = null;

		// Past a bend right at the junction
		for (; !line && start < arm.near + setback + 6; start += 1) {
			const path = start + barsAndStop < room ? getArmPath(arm, start, start + barsAndStop) : [];

			if (path.length > 1 && path.every(point => getBendAway(point, path[0], path[path.length - 1]) < MaxBend)) {
				line = path;
				break;
			}
		}

		if (!line) {
			return null;
		}

		const [[ax, az], [bx, bz]] = [line[0], line[line.length - 1]];
		const length = Math.hypot(bx - ax, bz - az);
		const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
		// `side` grows to the right of who drives towards the junction
		const at = (along: number, side: number): Point => [ax + dx * along + dz * side, az + dz * along - dx * side];
		const half = road.halfWidth;
		const inner = half - half * 2 * incoming / (incoming + outgoing);
		const own = getBox(at(0, 0), at(barsAndStop, 0), half * 2);

		// Two roads drawn over each other, such as a bus lane in the big road: one set of bars, and no lines through it
		if (taken.some(box => doBoxesOverlap(box, own))) {
			return start + barsAndStop;
		}

		taken.push(own);

		const count = Math.floor((half * 2 - BarEdgeGap * 2 - BarWidth) / BarStep) + 1;
		const addBar = (side: number): void => {
			paint.push({points: [at(0, side), at(BarLength, side)], width: BarWidth});
		};

		for (let i = 0; i < count; i++) {
			addBar((i - (count - 1) / 2) * BarStep);
		}

		flares.push(() => [-1, 1].forEach(direction => {
			for (let more = 1; more * BarStep <= MaxFlare; more++) {
				const side = direction * ((count - 1) / 2 + more) * BarStep;
				const outside = side + direction * (BarWidth / 2 + 0.15);
				const bar = getBox(at(0, side), at(BarLength, side), BarWidth);

				if (
					![0, BarLength].every(along => isPaved(...at(along, outside))) ||
					taken.some(box => box !== own && doBoxesOverlap(box, bar))
				) {
					break;
				}

				addBar(side);
				taken.push(bar);
			}
		}));

		if (!hasStop) {
			return start + BarLength + 0.3;
		}

		const stop = BarLength + StopGap;
		const [from, to] = [outgoing > 0 ? inner + 0.1 : inner + 0.2, half - 0.2];

		paint.push({points: [at(stop, from), at(stop, to)], width: StopWidth});

		const laneWidth = half * 2 / (incoming + outgoing);
		const getLane = (i: number): number => inner + laneWidth * (i + 0.5);
		const canFit = (end: number): boolean => {
			const path = start + end < room - FarSide ? getArmPath(arm, start, start + end) : [];

			return path.length > 1 && path.every(point => getBendAway(point, at(0, 0), at(10, 0)) < MaxBend);
		};
		let end = stop + StopWidth / 2;

		if (hasBox && canFit(stop + BoxDepth + 1)) {
			const rear = stop + BoxDepth;

			paint.push({points: [at(rear, from), at(rear, to)], width: BoxRearLine});
			[from + BoxLine / 2, to - BoxLine / 2].forEach(side => paint.push({points: [at(stop, side), at(rear, side)], width: BoxLine}));

			for (let i = 0; i < incoming; i++) {
				for (const {line: stroke, width} of Scooter) {
					paint.push({
						points: stroke.map(([u, v]) => at(rear - 0.7 - v * ScooterLength, getLane(i) + u * ScooterWidth)), width
					});
				}
			}

			end = rear + BoxRearLine / 2;
		}

		const clear = start + end;

		if (arm.rank === 3 && incoming > 1 && canFit(end + ArrowGap + ArrowLength)) {
			const tail = end + ArrowGap + ArrowLength;

			getLaneExits(incoming, getExits(arm, getCrossing(node, crossings))).forEach((exits, i) => {
				getArrow(exits).forEach(outline => paint.push({
					points: outline.map(([u, v]) => at(tail - v, getLane(i) + u)), width: null
				}));
			});
		}

		return clear;
	}
}
