import {isClockwise, setSkeletonLogLevel, solveSkeleton, Vector2} from "@proc-geo/core";

// Straight skeletons for hipped and gabled roofs. The solver is MIT; what is here turns its graph into one face for each
// edge of the outline, the way the roofs read them (docs/licenses.md has why it is this package, #1115)

export interface Skeleton {
	/** x, y and time: how far in from the walls. The corners of the rings come first, in their own order */
	vertices: [number, number, number][];
	/** Face `i` belongs to the edge that ends at corner `i`: it starts there and stops at the corner before */
	polygons: number[][];
}

/** The solver tells of everything it cannot do in what it returns */
setSkeletonLogLevel('silent');

/**
 * Rings are closed: the first point again at the end. The outer one comes first and goes from x to y, the inner ones the
 * other way. Null when it cannot be built
 */
export function buildSkeleton(rings: [number, number][][]): Skeleton | null {
	// Points on top of each other are one corner, also where they only are once drawn
	const loops = rings.map(ring => ring.slice(0, -1).map(([x, y]): Vector2 => ({x: Math.fround(x), y: Math.fround(y)}))
		.filter(({x, y}, i, all) => {
			const before = all[(i + all.length - 1) % all.length];

			return x !== before.x || y !== before.y;
		}));

	// The solver would turn them round itself, and the faces would lean outwards
	if (loops.some((loop, i) => loop.length < 3 || isClockwise(loop) !== i > 0)) {
		return null;
	}

	const {complete, diagnostics, graph, loopMaps} = solveSkeleton(loops[0], {holes: loops.slice(1).map(vertices => ({vertices}))});

	if (!complete || !loopMaps || diagnostics.some(({kind}) => kind === 'causality-violation')) {
		return null;
	}

	const nodes = graph.nodes.map(({position}) => position);
	const segments: [number, number][][] = Array.from({length: graph.numExteriorNodes}, () => []);

	for (const {id, culled, clockwiseExteriorEdgeIndex: a, widdershinsExteriorEdgeIndex: b} of graph.interiorEdges) {
		const {source, target} = graph.edges[id];

		if (!culled && target !== undefined && source !== target) {
			segments[a].push([source, target]);
			segments[b].push([source, target]);
		}
	}

	// The solver drops corners on a straight wall, so a few edges can share a face: `corners` holds those between its ends
	const faces: {chain: number[]; corners: number[]; loop: number; last: number}[] = [];

	for (let loop = 0; loop < loops.length; loop++) {
		const {vertexToNode, edgeToEdge} = loopMaps[loop];
		const count = loops[loop].length;

		for (let last = 0; last < count; last++) {
			if (vertexToNode[last] < 0) {
				continue;
			}

			const corners: number[] = [];
			let first = (last + count - 1) % count;

			while (vertexToNode[first] < 0) {
				corners.push(first);
				first = (first + count - 1) % count;
			}

			const chain = getChain(segments[edgeToEdge[first]], vertexToNode[last], vertexToNode[first]);

			if (!chain) {
				return null;
			}

			faces.push({chain, corners, loop, last});
		}
	}

	// Cut the shared faces straight in from each dropped corner, and put the new point into the face beyond the ridge too
	const cuts = new Map<string, number>();

	for (const {chain, corners, loop} of faces) {
		const from = nodes[chain[chain.length - 1]];
		const to = nodes[chain[0]];
		const along = (p: Vector2): number => (p.x - from.x) * (to.x - from.x) + (p.y - from.y) * (to.y - from.y);

		for (const corner of corners) {
			const at = along(loops[loop][corner]);
			const next = chain.findIndex((node, i) => i > 0 && along(nodes[node]) <= at);

			if (next < 0) {
				return null;
			}

			const [a, b] = [chain[next - 1], chain[next]];
			const t = (along(nodes[a]) - at) / (along(nodes[a]) - along(nodes[b]));
			const isNew = t > 1e-6 && t < 1 - 1e-6;

			if (isNew) {
				nodes.push({x: nodes[a].x + (nodes[b].x - nodes[a].x) * t, y: nodes[a].y + (nodes[b].y - nodes[a].y) * t});

				for (const face of faces) {
					const i = face.chain.findIndex((node, i, all) => node === a && all[i + 1] === b || node === b && all[i + 1] === a);

					if (i >= 0) {
						face.chain.splice(i + 1, 0, nodes.length - 1);
					}
				}
			}

			cuts.set(`${loop} ${corner}`, isNew ? nodes.length - 1 : t < 0.5 ? a : b);
		}
	}

	const vertices = loops.flat().map(({x, y}): [number, number, number] => [x, y, 0]);
	const starts = loops.map((_, i) => loops.slice(0, i).reduce((sum, {length}) => sum + length, 0));
	const vertexOfNode = new Map<number, number>();
	const polygons: number[][] = [];

	loopMaps.forEach(({vertexToNode}, loop) => vertexToNode.forEach((node, i) => node >= 0 && vertexOfNode.set(node, starts[loop] + i)));

	for (const {chain, corners, loop, last} of faces) {
		const from = nodes[chain[chain.length - 1]];
		const to = nodes[chain[0]];
		const length = Math.hypot(to.x - from.x, to.y - from.y);
		const inner = chain.slice(1, -1).map(node => {
			if (!vertexOfNode.has(node)) {
				const {x, y} = nodes[node];
				const time = ((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x)) / length;

				vertexOfNode.set(node, vertices.push([Math.fround(x), Math.fround(y), Math.fround(time)]) - 1);
			}

			return node;
		});
		let start = last;

		for (const corner of [...corners, null]) {
			const cut = corner === null ? inner.length : inner.indexOf(cuts.get(`${loop} ${corner}`));
			const end = corner ?? (start + loops[loop].length - 1) % loops[loop].length;

			polygons[starts[loop] + start] = [
				starts[loop] + start,
				...inner.slice(0, cut + 1).map(node => vertexOfNode.get(node)),
				starts[loop] + end
			];
			inner.splice(0, cut);
			start = end;
		}
	}

	return {vertices, polygons};
}

/** The ways between the nodes, put in a row that goes from one end to the other */
function getChain(segments: [number, number][], start: number, end: number): number[] | null {
	const left = segments.filter(([a, b], i) => !segments.slice(0, i).some(([c, d]) => a === c && b === d || a === d && b === c));
	const chain = [start];

	while (chain[chain.length - 1] !== end) {
		const at = chain[chain.length - 1];
		const i = left.findIndex(segment => segment.includes(at));

		if (i < 0) {
			return null;
		}

		const [[a, b]] = left.splice(i, 1);

		chain.push(a === at ? b : a);
	}

	return chain;
}
