// Bridges out of the way of the train (#1163). The decks come from mapmoor; this raises those that would be hit, on ramps, and leaves out
// the stretch that cannot get up. 自己寫 decks：only this game has something going below that must not be hit
import type {BridgeMarks, BridgeSegment} from "../../../../mapmoor/bridges";

/** Something that goes along below bridges and must not be hit, as a train. Heights as the ground of the decks has them */
export interface Underpass {
	/** Where a deck of half width `half` is in its way: one with its top between `from` and `to` would be hit. Null: nothing there */
	at(x: number, z: number, half: number): {from: number; to: number} | null;
	/** Meters from the underside of a deck to its top */
	thickness: number;
	/** Rise per meter of the ramps at most, to get over it */
	steepest: number;
}

/** Meters between the looks along a stretch of deck */
const Look = 1;
/** Meters from the edge of a road to a path that goes up with it, at most */
const BesideReach = 12;

/** How high the top of this stretch has to be to clear what goes below it, or null: it is not in the way */
function getNeededTop(
	under: Underpass, ax: number, az: number, ay: number, bx: number, bz: number, by: number, half: number, scale: number
): number | null {
	const count = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (Look * scale)));
	let needed: number = null;

	for (let i = 0; i <= count; i++) {
		const t = i / count;
		const way = under.at(ax + (bx - ax) * t, az + (bz - az) * t, half);
		const top = ay + (by - ay) * t;
		const least = way && way.to + under.thickness * scale;

		// a hand of slack: what was raised to just that height is clear
		if (way && top >= way.from && top < least - 0.01 * scale) {
			needed = Math.max(needed ?? least, least);
		}
	}

	return needed;
}

interface Node {
	/** Height without rise */
	base: number;
	rise: number;
	links: {to: number; length: number}[];
}

/** Raises each node that has to, and what hangs together with it as far as a ramp of `slope` (or steeper) reaches */
function raise(segments: BridgeSegment[], ends: [number, number][], nodes: Node[], under: Underpass, slope: number, scale: number): void {
	const wanted = new Map<number, number>();

	segments.forEach((s, i) => {
		const needed = getNeededTop(under, s.ax, s.az, s.ay, s.bx, s.bz, s.by, s.half, scale);

		if (needed !== null) {
			ends[i].forEach(n => wanted.set(n, Math.max(wanted.get(n) ?? 0, needed - nodes[n].base)));
		}
	});

	if (!wanted.size) {
		return;
	}

	// the way to where a deck is down: a ramp has that much room
	const distances = new Map<number, number>();
	const open: number[] = [];

	nodes.forEach((node, n) => {
		if (node.links.length === 1 && node.rise < 0.01 * scale) {
			distances.set(n, 0);
			open.push(n);
		}
	});

	while (open.length) {
		const n = open.pop();

		for (const {to, length} of nodes[n].links) {
			const way = distances.get(n) + length;

			if (way < (distances.get(to) ?? Infinity)) {
				distances.set(to, way);
				open.push(to);
			}
		}
	}

	for (const [node, up] of wanted) {
		const steep = Math.max(slope, up / (distances.get(node) ?? Infinity));

		// too near an end: this stretch is left out
		if (up <= nodes[node].rise || steep > under.steepest) {
			continue;
		}

		nodes[node].rise = up;

		const raised = [node];

		while (raised.length) {
			const n = raised.pop();

			for (const {to, length} of nodes[n].links) {
				if (nodes[n].rise - length * steep > nodes[to].rise + 0.01) {
					nodes[to].rise = nodes[n].rise - length * steep;
					raised.push(to);
				}
			}
		}
	}
}

/** How much the road beside this place has been raised */
function getLift(roads: {s: BridgeSegment; a: number; b: number}[], x: number, z: number, reach: number): number {
	let nearest = Infinity;
	let lift = 0;

	for (const {s, a, b} of roads) {
		const dx = s.bx - s.ax;
		const dz = s.bz - s.az;
		const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
		const gap = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) - s.half;

		if (gap <= reach && gap < nearest) {
			nearest = gap;
			lift = a + (b - a) * t;
		}
	}

	return lift;
}

/**
 * The same decks, out of the way of what goes below
 * @param slope of the ramps these decks have
 */
export default function clearDecks(
	segments: BridgeSegment[], under: Underpass, slope: number, scale: number, marks: Pick<BridgeMarks, 'beside'>
): BridgeSegment[] {
	const own = segments.filter(s => !(s.flags & marks.beside));
	const nodes: Node[] = [];
	const found = new Map<string, number>();
	const getNode = (x: number, z: number, y: number, rise: number): number => {
		const key = `${x} ${z} ${(y - rise).toFixed(3)}`;

		if (!found.has(key)) {
			found.set(key, nodes.push({base: y - rise, rise, links: []}) - 1);
		}

		return found.get(key);
	};
	const ends = own.map((s): [number, number] => {
		const a = getNode(s.ax, s.az, s.ay, s.riseA);
		const b = getNode(s.bx, s.bz, s.by, s.riseB);
		const length = Math.hypot(s.bx - s.ax, s.bz - s.az);

		nodes[a].links.push({to: b, length});
		nodes[b].links.push({to: a, length});

		return [a, b];
	});

	raise(own, ends, nodes, under, slope, scale);

	const lifted: {s: BridgeSegment; a: number; b: number}[] = [];
	const out = own.map((s, i): BridgeSegment => {
		const [a, b] = ends[i].map(n => nodes[n]);
		const [up, on] = [a.rise - s.riseA, b.rise - s.riseB];

		if (!up && !on) {
			return s;
		}

		lifted.push({s, a: up, b: on});

		return {...s, ay: a.base + a.rise, by: b.base + b.rise, riseA: a.rise, riseB: b.rise};
	});

	// a path beside a road goes up with it
	for (const s of segments) {
		if (s.flags & marks.beside) {
			const up = getLift(lifted, s.ax, s.az, BesideReach * scale);
			const on = getLift(lifted, s.bx, s.bz, BesideReach * scale);

			out.push(up || on ? {...s, ay: s.ay + up, by: s.by + on, riseA: s.riseA + up, riseB: s.riseB + on} : s);
		}
	}

	return out.filter(s => getNeededTop(under, s.ax, s.az, s.ay, s.bx, s.bz, s.by, s.half, scale) === null);
}
