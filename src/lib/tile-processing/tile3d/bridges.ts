// Bridges (#686) from the layer `bridge` of the map tiles: which way goes over, and how high its deck is everywhere.
// Knows nothing of the game. Meant to move to mapmoor with the road geometry (mapmoor#5)

export interface BridgeRules {
	/** Meters a deck of OSM layer 1 rises above its two ends, and each layer more adds */
	clearance: number;
	perLayer: number;
	/** Rise per meter of the ramps */
	slope: number;
	/** Meters: what is shorter in all is a culvert and stays flat */
	minLength: number;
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
	/** Half of the width */
	half: number;
	/** Meters of the map above the straight way between the ends, at a and b */
	riseA: number;
	riseB: number;
	/** Height of the ground below a and b */
	groundA: number;
	groundB: number;
	/** `PieceFlags` of its piece */
	flags: number;
	/** The way to its edge at a and b, one side, where it does not go straight across: at the bends of a footbridge */
	sideA?: [number, number];
	sideB?: [number, number];
}

export interface Point {x: number; y: number}
export interface Line {nodes: Point[]; osmReference?: {type: number; id: number}; descriptor: {pathType?: string; width?: number; bridgeLayer?: number}}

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
	LandEnd = 128
}
/** Meters between the places a deck is bent at */
const Step = 8;
/** Meters: nodes this close are one */
const Weld = 0.7;
const MaxSources = 12;

/**
 * The roadway bridges of one tile, in its coordinates, ends at the edge of the tile marked. One after the other:
 * layer, width, flags, number of points, then x and z of each
 */
export function getBridgePieces(bridges: Line[], polylines: Line[], tileSize: number, scale: number): Float32Array {
	const widths = new Map<number, number>();

	for (const {descriptor, osmReference} of polylines) {
		if (descriptor.pathType === 'roadway' && osmReference) {
			widths.set(osmReference.id, (descriptor.width || 6) * scale);
		}
	}

	const out: number[] = [];

	for (const {nodes, osmReference, descriptor} of bridges) {
		const width = widths.get(osmReference?.id);

		if (width !== undefined) {
			addPieces(out, nodes, descriptor.bridgeLayer || 1, width, 0, tileSize);
		}
	}

	return new Float32Array(out);
}

/** The parts of a way that lie in the tile. `more`: flags of the way, those of its ends go to the parts that have them */
export function addPieces(out: number[], nodes: Point[], layer: number, width: number, more: number, tileSize: number): void {
	const {LandStart, LandEnd} = PieceFlags;
	const all = more & ~(LandStart | LandEnd);
	let points: number[] = [];
	let flags = 0;
	const close = (cut: number): void => {
		if (points.length >= 4) {
			out.push(layer, width, flags | cut | all, points.length / 2, ...points);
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

		points.push(x + dx * to, y + dy * to);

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
 * @param foot the footbridges instead of the roads, by their own rules
 */
export function buildDecks(
	tiles: {x: number; z: number; pieces: Float32Array}[],
	getGround: (x: number, z: number) => number | null,
	rules: BridgeRules,
	scale: number,
	foot: {rules: FootbridgeRules; isLoaded: (x: number, z: number) => boolean} = null
): BridgeSegment[] {
	const nodes: Node[] = [];
	const edges: {a: number; b: number; half: number; layer: number; length: number; flags: number}[] = [];
	const step = foot ? foot.rules.step : Step;
	const cells: Map<string, number[]> = new Map();
	const weld = Weld * scale;

	const getNode = (x: number, z: number, cut: boolean, isLanding: boolean): number => {
		if (isLanding) {
			return nodes.push({x, z, cut, links: []}) - 1;
		}

		const [cx, cz] = [Math.floor(x / weld), Math.floor(z / weld)];

		for (let i = cx - 1; i <= cx + 1; i++) {
			for (let j = cz - 1; j <= cz + 1; j++) {
				const found = cells.get(`${i} ${j}`)?.find(n => Math.hypot(nodes[n].x - x, nodes[n].z - z) < weld);

				if (found !== undefined) {
					nodes[found].cut ||= cut;
					return found;
				}
			}
		}

		const key = `${cx} ${cz}`;
		cells.set(key, (cells.get(key) ?? []).concat(nodes.length));

		return nodes.push({x, z, cut, links: []}) - 1;
	};

	for (const {x, z, pieces} of tiles) {
		for (let at = 0; at < pieces.length; at += 4 + pieces[at + 3] * 2) {
			const [layer, width, flags, count] = pieces.subarray(at, at + 4);
			let previous = -1;

			if (!!(flags & PieceFlags.Foot) !== !!foot) {
				continue;
			}

			for (let i = 0; i < count; i++) {
				const [px, pz] = [x + pieces[at + 4 + i * 2], z + pieces[at + 5 + i * 2]];
				const [fromX, fromZ] = previous === -1 ? [px, pz] : [nodes[previous].x, nodes[previous].z];
				const parts = previous === -1 ? 1 : Math.max(1, Math.ceil(Math.hypot(px - fromX, pz - fromZ) / (step * scale)));

				for (let j = 1; j <= parts; j++) {
					const isEnd = (start: number, end: number): boolean =>
						j === parts && (i === 0 && !!(flags & start) || i === count - 1 && !!(flags & end));
					const node = getNode(
						fromX + (px - fromX) * j / parts, fromZ + (pz - fromZ) * j / parts,
						isEnd(CutStart, CutEnd), isEnd(PieceFlags.LandStart, PieceFlags.LandEnd)
					);

					if (previous !== -1 && previous !== node && !nodes[previous].links.some(link => link.to === node)) {
						const length = Math.hypot(nodes[node].x - nodes[previous].x, nodes[node].z - nodes[previous].z);
						const edge = edges.push({a: previous, b: node, half: width / 2, layer, length, flags}) - 1;

						nodes[previous].links.push({to: node, length, edge});
						nodes[node].links.push({to: previous, length, edge});
					}

					previous = node;
				}
			}
		}
	}

	if (foot) {
		// nothing goes on in the tile next to it, which is here: the deck comes down at the edge
		nodes.filter(({cut, links}) => cut && links.length === 1).forEach(node => {
			node.cut = ![1, -1].every(d => foot.isLoaded(node.x + d * scale, node.z) && foot.isLoaded(node.x, node.z + d * scale));
		});
	}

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
		const isCut = component.some(n => nodes[n].cut && nodes[n].links.length === 1);

		// a short footbridge is not among the pieces to begin with
		if (!foot && length < rules.minLength * scale && !isCut) {
			continue;
		}

		const {clearance, perLayer, slope} = foot ?
			getFootRise(foot.rules, component.reduce((all, n) => nodes[n].links.reduce((f, link) => f | edges[link.edge].flags, all), 0), length / scale) :
			rules;

		const ground = component.map(n => getGround(nodes[n].x, nodes[n].z));

		if (ground.some(h => h === null)) {
			continue;
		}

		const sources = component.filter(n => nodes[n].links.length === 1 && !nodes[n].cut).slice(0, MaxSources)
			.map(n => ({height: ground[component.indexOf(n)], distances: getDistances(nodes, n)}));
		const cap = new Map(component.map(n => [n, scale * (
			clearance + perLayer * (Math.max(1, ...nodes[n].links.map(link => edges[link.edge].layer)) - 1)
		)]));

		for (const n of component) {
			rise[n] = Math.min(cap.get(n), ...sources.map(source => source.distances.get(n) * slope));
		}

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

		component.forEach((n, i) => {
			let [sum, weights] = [0, 0];
			let own: number = null;

			for (const source of sources) {
				const distance = source.distances.get(n);

				if (distance === 0) {
					own = source.height;
				}

				sum += source.height / distance;
				weights += 1 / distance;
			}

			const level = own ?? (sources.length ? sum / weights : ground[i]);

			height[n] = Math.max(ground[i], level) + rise[n];
			grounds[n] = ground[i];
		});
	}

	return edges
		.filter(({a, b}) => height[a] !== null && height[b] !== null)
		.map(({a, b, half, flags}) => ({
			ax: nodes[a].x, ay: height[a], az: nodes[a].z,
			bx: nodes[b].x, by: height[b], bz: nodes[b].z,
			half, riseA: rise[a], riseB: rise[b], groundA: grounds[a], groundB: grounds[b], flags,
			...(foot ? {sideA: getSide(nodes, a, b, half, 1), sideB: getSide(nodes, b, a, half, -1)} : {})
		}));
}

/** Places just over the edge of the tile, where a footbridge goes on that is cut there: it waits for the tiles they are on */
export function getPlacesBeyond(tile: {x: number; z: number; pieces: Float32Array}, scale: number): [number, number][] {
	const places: [number, number][] = [];

	for (let at = 0; at < tile.pieces.length; at += 4 + tile.pieces[at + 3] * 2) {
		const [, , flags, count] = tile.pieces.subarray(at, at + 4);

		for (const [cut, i] of flags & PieceFlags.Foot ? [[CutStart, 0], [CutEnd, count - 1]] : []) {
			if (flags & cut) {
				const [x, z] = [tile.x + tile.pieces[at + 4 + i * 2], tile.z + tile.pieces[at + 5 + i * 2]];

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

/** Along the bridge from one node to all that it reaches */
function getDistances(nodes: Node[], from: number): Map<number, number> {
	const distances = new Map([[from, 0]]);
	const open = [from];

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

/** Meters of the map: the squares the segments are found by */
const Cell = 32;

/** Finds the decks over a place */
export class DeckIndex {
	private readonly cells: Map<string, BridgeSegment[]> = new Map();

	public constructor(public readonly segments: BridgeSegment[] = []) {
		for (const s of segments) {
			for (let i = Math.floor((Math.min(s.ax, s.bx) - s.half) / Cell); i <= Math.floor((Math.max(s.ax, s.bx) + s.half) / Cell); i++) {
				for (let j = Math.floor((Math.min(s.az, s.bz) - s.half) / Cell); j <= Math.floor((Math.max(s.az, s.bz) + s.half) / Cell); j++) {
					const key = `${i} ${j}`;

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
		for (const s of this.cells.get(`${Math.floor(x / Cell)} ${Math.floor(z / Cell)}`) ?? []) {
			const [dx, dz] = [s.bx - s.ax, s.bz - s.az];
			const t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
			const [ox, oz, reach] = [x - s.ax - dx * t, z - s.az - dz * t, s.half - margin];

			if (s !== but && ox * ox + oz * oz <= reach * reach && Math.abs(s.ay + (s.by - s.ay) * t - height) < near) {
				return true;
			}
		}

		return false;
	}

	/** Heights of the decks above and below this place */
	public getHeights(x: number, z: number, but: BridgeSegment = null, margin: number = 0): number[] {
		const heights: number[] = [];

		for (const s of this.cells.get(`${Math.floor(x / Cell)} ${Math.floor(z / Cell)}`) ?? []) {
			const [dx, dz] = [s.bx - s.ax, s.bz - s.az];
			const t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));

			if (s !== but && Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) <= s.half - margin) {
				heights.push(s.ay + (s.by - s.ay) * t);
			}
		}

		return heights;
	}
}

/** From the middle of the deck to its edge, at a and at b */
export function getSides({ax, az, bx, bz, half, sideA, sideB}: BridgeSegment): [number, number][] {
	const share = half / Math.hypot(bx - ax, bz - az);
	const straight: [number, number] = [-(bz - az) * share, (bx - ax) * share];

	return [sideA ?? straight, sideB ?? straight];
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
	const [[sx, sz], [ex, ez]] = getSides(segment);
	const count = Math.max(1, Math.ceil(length / (ParapetPiece * scale)));
	const isOpen = (i: number): boolean => {
		const t = (i + 0.5) / count;

		return index.isCovered(
			ax + (bx - ax) * t + (sx + (ex - sx) * t) * side, az + (bz - az) * t + (sz + (ez - sz) * t) * side, segment, 0.3 * scale, ay + (by - ay) * t, 2 * scale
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
