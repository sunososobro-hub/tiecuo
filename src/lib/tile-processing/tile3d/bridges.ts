// Bridges (#686) from the layer `bridge` of the map tiles: how high the deck is everywhere. Which ways get one: `roadBridges.ts`, `footbridges.ts`.
// Knows nothing of the game. Meant to move to mapmoor with the road geometry (mapmoor#5)

import {finish} from "~/lib/steps";

export interface BridgeRules {
	/** Meters a deck of OSM layer 1 rises above its two ends, and each layer more adds */
	clearance: number;
	perLayer: number;
	/** Rise per meter of the ramps */
	slope: number;
	/** Meters: what is shorter in all is a culvert and stays flat, see `getLong` */
	minLength: number;
}

/** What lies on the deck of a road, in the direction of its line */
export interface DeckPaint {
	/** Meters of the map: how much sidewalk there is beside the roadway, on its left and its right */
	walkLeft: number;
	walkRight: number;
	/** U of the road at its right and its left edge, which also says what lanes it has: see `getRoadUV` */
	minU: number;
	maxU: number;
	/** Which of `ProjectedTextures` */
	material: number;
}

/** What people walk and cycle over, see `footbridges.ts`. `clearance` is that of a boardwalk */
export interface FootbridgeRules extends BridgeRules {
	/** Meters over the ends, where a road or a railway goes below, or a river */
	overRoad: number;
	overWater: number;
	/** Rise per meter of the ramps of a bridge over a road, at most */
	steepest: number;
	/** Meters: no narrower than this */
	minWidth: number;
	/** Meters between the places a deck is bent at */
	step: number;
}

export interface BridgeSegment {
	ax: number; ay: number; az: number;
	bx: number; by: number; bz: number;
	/** Half of the width; of a road without its sidewalks */
	half: number;
	/** Meters of the map above the straight way between the ends, at a and b */
	riseA: number;
	riseB: number;
	/** Height of the ground below a and b */
	groundA: number;
	groundB: number;
	/** `PieceFlags` of its piece */
	flags: number;
	/** Null on a footbridge */
	paint?: DeckPaint;
	/** The way to its edge at a and b, one side, where it does not go straight across: at the bends */
	sideA?: [number, number];
	sideB?: [number, number];
}

/** Something that goes along below bridges and must not be hit, as a train (#1163). Heights as `getGround` has them */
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

/** How high the top of this stretch has to be to clear what goes below it, or null: it is not in the way */
export function getNeededTop(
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

export interface Point {x: number; y: number}
export interface Line {nodes: Point[]; osmReference?: {type: number; id: number}; descriptor: {pathType?: string; width?: number; bridgeLayer?: number; bridgeStructure?: string}}

const CutStart = 1;
const CutEnd = 2;
/** What a piece of a footbridge has besides, see `footbridges.ts` */
export enum PieceFlags {
	Foot = 4,
	Wood = 8,
	OverRoad = 16,
	OverWater = 32,
	/** A path on the ground comes in at this end: the deck is down there, whatever goes on behind it */
	LandStart = 64,
	LandEnd = 128,
	/** Of a road bridge: it goes as high as the road beside it */
	Beside = 256,
	/** Of a footbridge: it hangs from cables, see `suspension.ts` */
	Hung = 512
}
/** Numbers of a piece before its points */
const Head = 9;
/** Meters a sidewalk is over the roadway */
export const KerbHeight = 0.15;
/** Rise per meter of a path beside a road */
const SteepestPath = 0.3;
/** Meters from the edge of a road to a path that goes up with it, at most */
const BesideReach = 12;
/** Meters between the places a deck is bent at */
const Step = 8;
/** Meters: nodes this close are one */
const Weld = 0.7;
/** Steps to the heights of the forks of a big interchange */
const MaxRounds = 300;

/**
 * The parts of a way that lie in the tile, in its coordinates, ends at the edge of the tile marked. One after the other:
 * layer, width, flags, number of points, the five of `DeckPaint`, then x and z of each point.
 * @param more flags of the way, those of its ends go to the parts that have them
 */
export function addPieces(out: number[], nodes: Point[], layer: number, width: number, more: number, tileSize: number, paint: DeckPaint = null): void {
	const {LandStart, LandEnd} = PieceFlags;
	const all = more & ~(LandStart | LandEnd);
	const looks = paint ? [paint.walkLeft, paint.walkRight, paint.minU, paint.maxU, paint.material] : [0, 0, 0, 0, 0];
	let points: number[] = [];
	let flags = 0;
	const close = (cut: number): void => {
		if (points.length >= 4) {
			out.push(layer, width, flags | cut | all, points.length / 2, ...looks, ...points);
		}

		points = [];
		flags = 0;
	};

	for (let i = 0; i < nodes.length - 1; i++) {
		const {x, y} = nodes[i];
		const dx = nodes[i + 1].x - x;
		const dy = nodes[i + 1].y - y;
		let [from, to] = [0, 1];

		// Liang-Barsky: the part of this stretch that lies in the tile
		for (const [p, q] of [[-dx, x], [dx, tileSize - x], [-dy, y], [dy, tileSize - y]]) {
			if (p === 0) {
				to = q < 0 ? -1 : to;
			} else if (p < 0) {
				from = Math.max(from, q / p);
			} else {
				to = Math.min(to, q / p);
			}
		}

		if (to <= from) {
			close(CutEnd);
			continue;
		}

		if (!points.length) {
			flags = from > 0 ? CutStart : 0;
			// a way that the source of the tiles has cut already, at this very edge
			flags ||= i === 0 && isOnEdge(x, y, tileSize) ? CutStart : 0;
			flags ||= i === 0 ? more & LandStart : 0;
			points.push(x + dx * from, y + dy * from);
		}

		// twice the same place has no direction
		if (Math.hypot(dx, dy) * (to - from) > 0.01) {
			points.push(x + dx * to, y + dy * to);
		}

		if (to < 1) {
			close(CutEnd);
		}
	}

	const last = nodes[nodes.length - 1];
	close(isOnEdge(last.x, last.y, tileSize) ? CutEnd : more & LandEnd);
}

const isOnEdge = (x: number, y: number, size: number): boolean =>
	Math.min(Math.abs(x), Math.abs(y), Math.abs(size - x), Math.abs(size - y)) < 0.05;

interface Node {x: number; z: number; cut: boolean; links: {to: number; length: number; edge: number}[]}

/**
 * The decks of all the pieces together, wherever their tiles lie. A deck leaves the ground at the ends of the bridge,
 * runs level with them and rises between. An end at the edge of a tile whose neighbour is not here is no end
 * @param tiles pieces with the corner of their tile
 * @param getGround null where the height is not known yet: that bridge waits
 * @param scale meters of the map per real meter
 * @param isLoaded whether the tile over this place is here: a deck that is cut there and does not go on in it comes down at its edge
 * @param foot the footbridges instead of the roads, by their own rules
 */
export function buildDecks(...options: Parameters<typeof buildDecksInSteps>): BridgeSegment[] {
	return finish(buildDecksInSteps(...options));
}

/** Work done between two steps: about a millisecond */
const Many = 300;

/** The same a little at a time: a city has 150 km of decks */
export function *buildDecksInSteps(
	tiles: {x: number; z: number; pieces: Float32Array}[],
	getGround: (x: number, z: number) => number | null,
	rules: BridgeRules,
	scale: number,
	isLoaded: (x: number, z: number) => boolean = (): boolean => false,
	foot: FootbridgeRules = null,
	under: Underpass = null
): Generator<void, BridgeSegment[]> {
	const nodes: Node[] = [];
	const edges: {a: number; b: number; half: number; layer: number; length: number; flags: number; paint: DeckPaint}[] = [];
	/** Paths that go up beside the roads: where they bend */
	const beside: {points: [number, number][]; half: number; flags: number}[] = [];
	const step = foot ? foot.step : Step;
	const cells: Map<number, number[]> = new Map();
	const weld = Weld * scale;

	/** @param isOwn joined to nothing: where a deck comes down, and between the points of the map, where another may just cross */
	const getNode = (x: number, z: number, cut: boolean, isOwn: boolean): number => {
		if (isOwn) {
			return nodes.push({x, z, cut, links: []}) - 1;
		}

		const [cx, cz] = [Math.floor(x / weld), Math.floor(z / weld)];

		for (let i = cx - 1; i <= cx + 1; i++) {
			for (let j = cz - 1; j <= cz + 1; j++) {
				const found = cells.get(getCell(i, j))?.find(n => Math.hypot(nodes[n].x - x, nodes[n].z - z) < weld);

				if (found !== undefined) {
					nodes[found].cut ||= cut;
					return found;
				}
			}
		}

		const key = getCell(cx, cz);
		cells.set(key, (cells.get(key) ?? []).concat(nodes.length));

		return nodes.push({x, z, cut, links: []}) - 1;
	};

	let next = Many;

	for (const {x, z, pieces} of tiles) {
		for (let at = 0; at < pieces.length; at += Head + pieces[at + 3] * 2) {
			const [layer, width, flags, count, walkLeft, walkRight, minU, maxU, material] = pieces.subarray(at, at + Head);
			const paint = foot ? null : {walkLeft, walkRight, minU, maxU, material};
			let previous = -1;

			if (!foot && flags & PieceFlags.Beside) {
				beside.push({half: width / 2, flags, points: Array.from({length: count}, (_, i): [number, number] => (
					[x + pieces[at + Head + i * 2], z + pieces[at + Head + 1 + i * 2]]
				))});
			}

			if (flags & PieceFlags.Beside || !!(flags & PieceFlags.Foot) !== !!foot) {
				continue;
			}

			if (nodes.length > next) {
				next = nodes.length + Many;
				yield;
			}

			for (let i = 0; i < count; i++) {
				const [px, pz] = [x + pieces[at + Head + i * 2], z + pieces[at + Head + 1 + i * 2]];
				const [fromX, fromZ] = previous === -1 ? [px, pz] : [nodes[previous].x, nodes[previous].z];
				const parts = previous === -1 ? 1 : Math.max(1, Math.ceil(Math.hypot(px - fromX, pz - fromZ) / (step * scale)));

				for (let j = 1; j <= parts; j++) {
					const isEnd = (start: number, end: number): boolean =>
						j === parts && (i === 0 && !!(flags & start) || i === count - 1 && !!(flags & end));
					const node = getNode(
						fromX + (px - fromX) * j / parts, fromZ + (pz - fromZ) * j / parts,
						isEnd(CutStart, CutEnd), j < parts || isEnd(PieceFlags.LandStart, PieceFlags.LandEnd)
					);

					if (previous !== -1 && previous !== node && !nodes[previous].links.some(link => link.to === node)) {
						const length = Math.hypot(nodes[node].x - nodes[previous].x, nodes[node].z - nodes[previous].z);
						const edge = edges.push({a: previous, b: node, half: width / 2, layer, length, flags, paint}) - 1;

						nodes[previous].links.push({to: node, length, edge});
						nodes[node].links.push({to: previous, length, edge});
					}

					previous = node;
				}
			}
		}
	}

	// nothing goes on in the tile next to it, which is here: the deck comes down at the edge
	nodes.filter(({cut, links}) => cut && links.length === 1).forEach(node => {
		node.cut = ![1, -1].every(d => isLoaded(node.x + d * scale, node.z) && isLoaded(node.x, node.z + d * scale));
	});

	const height = new Array<number>(nodes.length).fill(null);
	const rise = new Array<number>(nodes.length).fill(0);
	const grounds = new Array<number>(nodes.length).fill(null);
	const seen = new Uint8Array(nodes.length);

	for (let start = 0; start < nodes.length; start++) {
		if (seen[start]) {
			continue;
		}

		const component = [start];
		seen[start] = 1;

		for (let i = 0; i < component.length; i++) {
			for (const {to} of nodes[component[i]].links) {
				if (!seen[to]) {
					seen[to] = 1;
					component.push(to);
				}
			}
		}

		const length = component.reduce((sum, n) => sum + nodes[n].links.reduce((s, link) => s + link.length, 0), 0) / 2;
		const {clearance, perLayer, slope} = foot ?
			getFootRise(foot, component.reduce((all, n) => nodes[n].links.reduce((f, link) => f | edges[link.edge].flags, all), 0), length / scale) :
			rules;

		const ground: number[] = [];

		for (const n of component) {
			ground.push(getGround(nodes[n].x, nodes[n].z));

			if (ground.length % Many === 0) {
				yield;
			}
		}

		if (ground.some(h => h === null)) {
			continue;
		}

		const ends = component.filter(n => nodes[n].links.length === 1 && !nodes[n].cut);
		const distances = getDistances(nodes, ends);
		yield;

		const levels = getLevels(nodes, component, new Map(ends.map(n => [n, getGround(nodes[n].x, nodes[n].z)])));

		for (const n of component) {
			const cap = scale * (clearance + perLayer * (Math.max(1, ...nodes[n].links.map(link => edges[link.edge].layer)) - 1));

			rise[n] = Math.min(cap, (distances.get(n) ?? Infinity) * slope);
		}

		yield;

		// no step where two layers meet: what is beside a higher deck climbs to it
		const queue = [...component];

		while (queue.length) {
			const n = queue.pop();

			for (const {to, length} of nodes[n].links) {
				if (rise[n] - length * slope > rise[to] + 0.01) {
					rise[to] = rise[n] - length * slope;
					queue.push(to);
				}
			}
		}

		const base = new Map(component.map((n, i) => [n, Math.max(ground[i], levels?.get(n) ?? ground[i])]));

		// over what goes below: higher, with ramps that still come down at the ends, steeper if it has to be
		if (under) {
			const wanted = new Map<number, number>();

			for (const n of component) {
				for (const {to, edge} of nodes[n].links) {
					const needed = n < to ? getNeededTop(under, nodes[n].x, nodes[n].z, base.get(n) + rise[n],
						nodes[to].x, nodes[to].z, base.get(to) + rise[to], edges[edge].half, scale) : null;

					if (needed !== null) {
						[n, to].forEach(m => wanted.set(m, Math.max(wanted.get(m) ?? 0, needed - base.get(m))));
					}
				}
			}

			for (const [node, up] of wanted) {
				const steep = Math.max(slope, up / (distances.get(node) ?? Infinity));

				// too near an end: this stretch is left out below
				if (up <= rise[node] || steep > under.steepest) {
					continue;
				}

				rise[node] = up;

				const raised = [node];

				while (raised.length) {
					const n = raised.pop();

					for (const {to, length} of nodes[n].links) {
						if (rise[n] - length * steep > rise[to] + 0.01) {
							rise[to] = rise[n] - length * steep;
							raised.push(to);
						}
					}
				}
			}
		}

		component.forEach((n, i) => {
			height[n] = base.get(n) + rise[n];
			grounds[n] = ground[i];
		});
	}

	const segments: BridgeSegment[] = [];

	for (const {a, b, half, flags, paint} of edges) {
		if (height[a] === null || height[b] === null ||
			// could not be raised: the stretch across is left out
			under && getNeededTop(under, nodes[a].x, nodes[a].z, height[a], nodes[b].x, nodes[b].z, height[b], half, scale) !== null) {
			continue;
		}

		segments.push({
			ax: nodes[a].x, ay: height[a], az: nodes[a].z,
			bx: nodes[b].x, by: height[b], bz: nodes[b].z,
			half, riseA: rise[a], riseB: rise[b], groundA: grounds[a], groundB: grounds[b], flags, paint,
			sideA: getSide(nodes, a, b, half, 1), sideB: getSide(nodes, b, a, half, -1)
		});

		if (segments.length % Many === 0) {
			yield;
		}
	}

	if (beside.length) {
		yield;

		const roads = new DeckIndex(segments);

		for (const path of beside) {
			yield;
			segments.push(...getBeside(path, roads, getGround, scale).filter(s =>
				!under || getNeededTop(under, s.ax, s.az, s.ay, s.bx, s.bz, s.by, s.half, scale) === null));
		}
	}

	return segments;
}

/** The deck of a path beside the roads: a kerb higher than the road next to them, on the ground where that has ended */
function getBeside(
	{points, half, flags}: {points: [number, number][]; half: number; flags: number}, roads: DeckIndex,
	getGround: (x: number, z: number) => number | null, scale: number
): BridgeSegment[] {
	const bends: Node[] = [];

	points.forEach(([x, z], i) => {
		const [px, pz] = points[i - 1] ?? [x, z];
		const parts = Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / (Step * scale)));

		for (let j = 1; j <= parts; j++) {
			const [nx, nz] = [px + (x - px) * j / parts, pz + (z - pz) * j / parts];
			const last = bends[bends.length - 1];

			if (!last || Math.hypot(nx - last.x, nz - last.z) > 0.01) {
				bends.push({x: nx, z: nz, cut: false, links: []});
			}
		}
	});
	bends.forEach(({links}, i) => links.push(...[i - 1, i + 1].filter(to => bends[to]).map(to => ({to, length: 0, edge: 0}))));

	// The map draws a path into the lanes of a road that is wider here than it is there: out to its edge, the more the higher it
	// is, for on the ground the path goes on where it was. Between two roads that are too near there is no room
	let road: ReturnType<DeckIndex['getNearest']> = null;
	let outward = bends.map(({x, z}): number[] => {
		road = roads.getNearest(x, z, half + BesideReach * scale, road?.top) ?? road;

		if (!road || road.gap >= half) {
			return [0, 0];
		}

		const by = (half - road.gap) * Math.min(1, Math.max(0, road.top - (getGround(x, z) ?? road.top)) / scale);
		const [dx, dz] = [road.outX * by, road.outZ * by];

		return by > 0 && roads.getHeights(x + dx, z + dz, null, 0.1 * scale).some(top => Math.abs(top - road.top) < scale) ? [0, 0] : [dx, dz];
	});

	// no corners where the road next to it changes
	for (let round = 0; round < 4; round++) {
		// the ends stay: there it meets the ground, or the same path in the next tile
		outward = outward.map((own, i) => own.map((v, k) => outward[i - 1] && outward[i + 1] ? (outward[i - 1][k] + v * 2 + outward[i + 1][k]) / 4 : v));
	}

	bends.forEach((bend, i) => {
		bend.x += outward[i][0];
		bend.z += outward[i][1];
	});

	const grounds = bends.map(({x, z}) => getGround(x, z));
	const hasRoads = bends.some(({x, z}) => roads.getNearest(x, z, half + BesideReach * scale) !== null);

	// the ground is not here yet, or the road is not: they come together
	if (grounds.includes(null) || !hasRoads) {
		return [];
	}

	let last: number = null;
	const tops = bends.map(({x, z}, i) => {
		const top = roads.getNearest(x, z, half + BesideReach * scale, last)?.top ?? null;

		last = top ?? last;

		return top === null ? grounds[i] : Math.max(grounds[i], top + KerbHeight * scale);
	});

	// From a ramp to the high road beside it the path climbs, it does not jump
	const limit = (i: number, from: number): void => {
		const reach = Math.hypot(bends[i].x - bends[from].x, bends[i].z - bends[from].z) * SteepestPath;

		tops[i] = Math.max(grounds[i], Math.min(tops[i], tops[from] + reach));
	};

	for (let i = 1; i < tops.length; i++) {
		limit(i, i - 1);
	}

	for (let i = tops.length - 2; i >= 0; i--) {
		limit(i, i + 1);
	}

	return bends.slice(1).map((b, i) => ({
		ax: bends[i].x, ay: tops[i], az: bends[i].z, bx: b.x, by: tops[i + 1], bz: b.z, half, flags, paint: null,
		riseA: tops[i] - grounds[i], riseB: tops[i + 1] - grounds[i + 1], groundA: grounds[i], groundB: grounds[i + 1],
		sideA: getSide(bends, i, i + 1, half, 1), sideB: getSide(bends, i + 1, i, half, -1)
	}));
}

/** The straight way between the ends at every place of a bridge: where it forks, in the middle of what its arms come to. Null without ends */
function getLevels(nodes: Node[], component: number[], ends: Map<number, number>): Map<number, number> | null {
	if (!ends.size) {
		return null;
	}

	const levels = new Map(ends);
	const forks = component.filter(n => !ends.has(n) && nodes[n].links.length !== 2);
	const isFork = new Set([...ends.keys(), ...forks]);
	const arms = new Map<number, {to: number; length: number; between: {n: number; at: number}[]}[]>();

	for (const start of isFork) {
		arms.set(start, nodes[start].links.map(link => {
			const between: {n: number; at: number}[] = [];
			let [previous, at, length] = [start, link.to, link.length];

			while (!isFork.has(at)) {
				between.push({n: at, at: length});

				const next = nodes[at].links.find(({to}) => to !== previous) ?? nodes[at].links[0];

				[previous, at, length] = [at, next.to, length + next.length];
			}

			return {to: at, length, between};
		}));
	}

	const middle = [...ends.values()].reduce((sum, h) => sum + h, 0) / ends.size;

	forks.forEach(n => levels.set(n, middle));

	for (let round = 0, change = 1; round < MaxRounds && change > 0.01; round++) {
		change = 0;

		for (const n of forks) {
			let [sum, weights] = [0, 0];

			for (const {to, length} of arms.get(n)) {
				sum += to === n ? 0 : levels.get(to) / length;
				weights += to === n ? 0 : 1 / length;
			}

			const level = weights ? sum / weights : middle;

			change = Math.max(change, Math.abs(level - levels.get(n)));
			levels.set(n, level);
		}
	}

	for (const [start, list] of arms) {
		for (const {to, length, between} of list) {
			const [from, end] = [levels.get(start) ?? middle, levels.get(to) ?? middle];

			between.forEach(({n, at}) => levels.set(n, from + (end - from) * at / length));
		}
	}

	return levels;
}

/** Places just over the edge of the tile, where a bridge goes on that is cut there: it waits for the tiles they are on */
export function getPlacesBeyond(tile: {x: number; z: number; pieces: Float32Array}, scale: number): [number, number][] {
	const places: [number, number][] = [];

	for (let at = 0; at < tile.pieces.length; at += Head + tile.pieces[at + 3] * 2) {
		const [, , flags, count] = tile.pieces.subarray(at, at + 4);

		for (const [cut, i] of [[CutStart, 0], [CutEnd, count - 1]]) {
			if (flags & cut) {
				const [x, z] = [tile.x + tile.pieces[at + Head + i * 2], tile.z + tile.pieces[at + Head + 1 + i * 2]];

				places.push([x + scale, z], [x - scale, z], [x, z + scale], [x, z - scale]);
			}
		}
	}

	return places;
}

/** How a footbridge rises, by what it goes over. Over a road the ramps are as steep as they have to be, up to `steepest` */
function getFootRise(rules: FootbridgeRules, flags: number, length: number): Pick<BridgeRules, 'clearance' | 'perLayer' | 'slope'> {
	const {overRoad, overWater, clearance, perLayer, slope, steepest} = rules;

	if (flags & PieceFlags.OverRoad) {
		// a third of the way up, a third level, a third down
		return {clearance: overRoad, perLayer, slope: Math.min(steepest, Math.max(slope, overRoad * 3 / length))};
	}

	return {clearance: flags & PieceFlags.OverWater ? overWater : clearance, perLayer: 0, slope};
}

/** From node `at` to the edge of the deck that goes on to `to`: half way between this stretch and the one before it */
function getSide(nodes: Node[], at: number, to: number, half: number, sign: number): [number, number] {
	const {x, z, links} = nodes[at];
	const getAcross = (from: Node, end: Node): [number, number] => {
		const length = Math.hypot(end.x - from.x, end.z - from.z);

		return [-(end.z - from.z) / length * sign, (end.x - from.x) / length * sign];
	};
	const [ax, az] = getAcross(nodes[at], nodes[to]);

	if (links.length !== 2) {
		return [ax * half, az * half];
	}

	const [bx, bz] = getAcross(nodes[links.find(link => link.to !== to).to], {x, z, cut: false, links});
	// at most twice as wide, in a hairpin
	const share = half / Math.max(0.5, 1 + ax * bx + az * bz);

	return [(ax + bx) * share, (az + bz) * share];
}

/** Along the bridge from the nearest of these nodes to all that they reach */
function getDistances(nodes: Node[], from: number[]): Map<number, number> {
	const distances = new Map(from.map(n => [n, 0]));
	const open = [...from];

	while (open.length) {
		const n = open.shift();

		for (const {to, length} of nodes[n].links) {
			const distance = distances.get(n) + length;

			if (!(distances.get(to) <= distance)) {
				distances.set(to, distance);
				open.push(to);
			}
		}
	}

	return distances;
}

/** One number for both: a map from numbers is much faster than one from text */
const getCell = (i: number, j: number): number => i * 0x4000000 + j;
/** Meters of the map: the squares the segments are found by */
const Cell = 32;

/** How wide the sidewalk of a deck is: `right` is over 0 on the right of its direction */
export const getWalk = ({paint}: BridgeSegment, right: number): number => paint ? right > 0 ? paint.walkRight : paint.walkLeft : 0;

/** Where a place is by a deck: the share of the way along it, how far it is from it, how far aside, and how wide the sidewalk is there */
function locate(s: BridgeSegment, x: number, z: number): {t: number; away: number; across: number; walk: number} {
	const [dx, dz] = [s.bx - s.ax, s.bz - s.az];
	const t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
	const [ox, oz] = [x - s.ax - dx * t, z - s.az - dz * t];

	const right = oz * dx - ox * dz;

	return {t, away: Math.hypot(ox, oz), across: Math.abs(right) / (Math.hypot(dx, dz) || 1), walk: getWalk(s, right)};
}

/** Finds the decks over a place */
export class DeckIndex {
	private readonly cells: Map<number, BridgeSegment[]> = new Map();
	private readonly kerb: number;

	/** @param scale meters of the map per real meter */
	public constructor(public readonly segments: BridgeSegment[] = [], scale: number = 1) {
		this.kerb = KerbHeight * scale;

		for (const s of segments) {
			const reach = s.half + Math.max(s.paint?.walkLeft ?? 0, s.paint?.walkRight ?? 0);

			for (let i = Math.floor((Math.min(s.ax, s.bx) - reach) / Cell); i <= Math.floor((Math.max(s.ax, s.bx) + reach) / Cell); i++) {
				for (let j = Math.floor((Math.min(s.az, s.bz) - reach) / Cell); j <= Math.floor((Math.max(s.az, s.bz) + reach) / Cell); j++) {
					const key = getCell(i, j);

					if (!this.cells.has(key)) {
						this.cells.set(key, []);
					}

					this.cells.get(key).push(s);
				}
			}
		}
	}

	/**
	 * Is there the roadway of another deck here, less than `near` above or below this height? As `getHeights`, without
	 * making a list: it is asked for every side of every stretch of every deck
	 */
	public isCovered(x: number, z: number, but: BridgeSegment, margin: number, height: number, near: number): boolean {
		for (const s of this.cells.get(getCell(Math.floor(x / Cell), Math.floor(z / Cell))) ?? []) {
			const [dx, dz] = [s.bx - s.ax, s.bz - s.az];
			const t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
			const [ox, oz] = [x - s.ax - dx * t, z - s.az - dz * t];
			const reach = s.half + getWalk(s, oz * dx - ox * dz) - margin;

			if (s !== but && ox * ox + oz * oz <= reach * reach && Math.abs(s.ay + (s.by - s.ay) * t - height) < near) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Height of the deck a road has here that goes this way: of one that crosses it above or below nothing is said
	 * @param heading as `Placed` has it, either way along the road
	 */
	public getAlong(x: number, z: number, heading: number): number | null {
		const [hx, hz] = [Math.sin(heading), Math.cos(heading)];
		let [best, height] = [Infinity, null as number];

		for (const s of this.cells.get(getCell(Math.floor(x / Cell), Math.floor(z / Cell))) ?? []) {
			const {t, away} = locate(s, x, z);
			const across = Math.abs((s.bx - s.ax) * hz - (s.bz - s.az) * hx) / Math.hypot(s.bx - s.ax, s.bz - s.az);
			const score = away / s.half + across * 2;

			if (s.paint && away <= s.half && across < 0.7 && score < best) {
				[best, height] = [score, s.ay + (s.by - s.ay) * t];
			}
		}

		return height;
	}

	/**
	 * The roadway nearest to this place, none further from its edge than `reach`: its height, how far away its edge is (less than 0 on it),
	 * and the way from its middle to here. `last`: of two decks the one that is as high as this
	 */
	public getNearest(
		x: number, z: number, reach: number, last: number | null = null
	): {top: number; gap: number; outX: number; outZ: number} | null {
		let [best, nearest]: [number, ReturnType<DeckIndex['getNearest']>] = [Infinity, null];

		for (let i = Math.floor((x - reach) / Cell); i <= Math.floor((x + reach) / Cell); i++) {
			for (let j = Math.floor((z - reach) / Cell); j <= Math.floor((z + reach) / Cell); j++) {
				for (const s of this.cells.get(getCell(i, j)) ?? []) {
					const {t, away} = locate(s, x, z);
					const top = s.ay + (s.by - s.ay) * t;
					// of two it lies on, the one whose middle is nearer
					const score = Math.max(0, away - s.half) + away / 100 + (last === null ? 0 : Math.abs(top - last));

					if (away - s.half < reach && score < best) {
						const [outX, outZ] = [x - s.ax - (s.bx - s.ax) * t, z - s.az - (s.bz - s.az) * t].map(v => v / (away || 1));

						best = score;
						nearest = {top, gap: away - s.half, outX, outZ};
					}
				}
			}
		}

		return nearest;
	}

	/** Heights of the decks above and below this place */
	public getHeights(x: number, z: number, but: BridgeSegment = null, margin: number = 0): number[] {
		const heights: number[] = [];

		for (const s of this.cells.get(getCell(Math.floor(x / Cell), Math.floor(z / Cell))) ?? []) {
			const {t, away, across, walk} = locate(s, x, z);
			const isWalk = across > s.half;

			if (s !== but && away <= s.half + (isWalk ? walk : 0) - margin) {
				heights.push(s.ay + (s.by - s.ay) * t + (isWalk ? this.kerb : 0));
			}
		}

		return heights;
	}
}

/** From the middle of the deck to its edge on the right (1) or the left (-1), at a and at b. `more`: that much further out */
export function getEdge({ax, az, bx, bz, half, sideA, sideB}: BridgeSegment, side: number, more: number = 0): [number, number][] {
	const share = half / Math.hypot(bx - ax, bz - az);
	const straight: [number, number] = [-(bz - az) * share, (bx - ax) * share];

	return [sideA ?? straight, sideB ?? straight].map(([x, z]) => [x * side * (1 + more / half), z * side * (1 + more / half)]);
}

/** Meters of the map: a parapet is looked at in pieces no longer than this */
const ParapetPiece = 1;

/**
 * The stretches of one side of a deck (1 or -1) that get a parapet, each as shares of the way from a to b. None where
 * another deck joins or forks off: what would stand on its roadway is left out, piece by piece
 */
export function getParapetSpans(index: DeckIndex, segment: BridgeSegment, side: number, scale: number): [number, number][] {
	const {ax, ay, az, bx, by, bz} = segment;
	const length = Math.hypot(bx - ax, bz - az);
	const [[sx, sz], [ex, ez]] = getEdge(segment, side, getWalk(segment, side));
	const count = Math.max(1, Math.ceil(length / (ParapetPiece * scale)));
	const isOpen = (i: number): boolean => {
		const t = (i + 0.5) / count;

		return index.isCovered(
			ax + (bx - ax) * t + sx + (ex - sx) * t, az + (bz - az) * t + sz + (ez - sz) * t, segment, 0.3 * scale, ay + (by - ay) * t, 2 * scale
		);
	};
	// nearly every side is all one or the other, and every deck is wider than half a stretch: three looks tell
	const [first, middle, last] = [isOpen(0), isOpen(count >> 1), isOpen(count - 1)];

	if (first === middle && middle === last) {
		return first ? [] : [[0, 1]];
	}

	const spans: [number, number][] = [];

	for (let i = 0; i < count; i++) {
		if (isOpen(i)) {
			continue;
		}

		const previous = spans[spans.length - 1];

		if (previous && previous[1] === i / count) {
			previous[1] = (i + 1) / count;
		} else {
			spans.push([i / count, (i + 1) / count]);
		}
	}

	return spans;
}
