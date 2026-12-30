import Config from "~/app/Config";
import {isInsidePolygon} from "~/lib/tile-processing/tile3d/taiwan/geometry";

// How far any point near water is from the bank (#121). Tile units (Mercator meters) unless a name says otherwise

/** Meters of water along the bank that get their own triangles; as far as depth goes in water.glsl, and the noise on it */
const WaterReach = 11;
/** Meters of land along the water that the bank may cover, as BANK_REACH in bank.glsl */
const LandReach = 6;
/** The middle of a stream looks at least this many meters from the bank, or a narrow one is as pale as a dirt road */
const MinLineDepth = 4;
/** Same grid and diagonals as the terrain, or the triangles would cut through a slope */
const TerrainCells = Math.round(Config.TileSize / Config.TerrainRingSize * Config.TerrainRingSegmentCount) * 2;
const CellsPerTerrainCell = 8;
/** The same out in a river, where only its direction changes */
const RiverCells = 4;
/** Lines narrower than this many meters get smaller cells: [width, times smaller] */
const NarrowLines: [number, number][] = [[5, 4], [10, 2]];

/** Meters from a house within which the bank is a concrete wall */
const TownReach = 30;
/** Corners per side of the tile where the way to the nearest house is measured */
const TownCells = 32;

export type Point = [number, number];

export interface WaterLine {
	points: Point[];
	halfWidth: number;
}

interface Edge {
	a: Point;
	b: Point;
	/** Half the width of a line, 0 for the outline of an area */
	halfWidth: number;
	detail: number;
}

interface Area {
	rings: Point[][];
	min: Point;
	max: Point;
}

function distanceToEdge(x: number, z: number, {a, b}: Edge): number {
	const dx = b[0] - a[0];
	const dz = b[1] - a[1];
	const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
}

/** Outlines end where the tile was cut out of the map: that is not a bank */
function isTileCut(a: Point, b: Point, size: number): boolean {
	return [0, 1].some(k => Math.abs(a[k] - b[k]) < 0.5 && (a[k] < 0.5 || a[k] > size - 0.5));
}

export class Shores {
	public readonly waterReach: number;
	public readonly landReach: number;
	public readonly minLineDepth: number;
	private readonly areas: Area[];
	/** Edges by terrain cell, each in every cell it matters to */
	private readonly buckets: Edge[][] = Array.from({length: TerrainCells ** 2}, () => []);

	public constructor(areas: Point[][][], lines: WaterLine[], public readonly size: number, mercatorScale: number) {
		this.waterReach = WaterReach * mercatorScale;
		this.landReach = LandReach * mercatorScale;
		this.minLineDepth = MinLineDepth * mercatorScale;
		this.areas = areas.map(rings => {
			const xs = rings.flatMap(ring => ring.map(p => p[0]));
			const zs = rings.flatMap(ring => ring.map(p => p[1]));

			return {
				rings,
				min: [xs.reduce((a, b) => Math.min(a, b), Infinity), zs.reduce((a, b) => Math.min(a, b), Infinity)],
				max: [xs.reduce((a, b) => Math.max(a, b), -Infinity), zs.reduce((a, b) => Math.max(a, b), -Infinity)]
			};
		});

		for (const area of this.areas) {
			for (const ring of area.rings) {
				for (let i = 0; i < ring.length; i++) {
					this.addOutline(ring[i], ring[(i + 1) % ring.length], area, 20 * mercatorScale, mercatorScale);
				}
			}
		}

		for (const {points, halfWidth} of lines) {
			const width = halfWidth * 2 / mercatorScale;
			const detail = NarrowLines.find(([below]) => width < below)?.[1] ?? 1;

			for (let i = 1; i < points.length; i++) {
				this.addEdge({a: points[i - 1], b: points[i], halfWidth, detail});
			}
		}
	}

	private addOutline(a: Point, b: Point, area: Area, step: number, mercatorScale: number): void {
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]);

		if (length < 1e-6 || isTileCut(a, b, this.size)) {
			return;
		}

		// A river comes in several pieces: where two of them touch there is no bank
		const parts = Math.ceil(length / step);
		const off: Point = [(b[1] - a[1]) / length * 0.5 * mercatorScale, -(b[0] - a[0]) / length * 0.5 * mercatorScale];

		for (let i = 0; i < parts; i++) {
			const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
			const [x, z] = at((i + 0.5) / parts);
			const isShared = this.areas.some(other => other !== area && (
				Shores.isInArea(x + off[0], z + off[1], other) || Shores.isInArea(x - off[0], z - off[1], other)
			));

			if (!isShared) {
				this.addEdge({a: at(i / parts), b: at((i + 1) / parts), halfWidth: 0, detail: 1});
			}
		}
	}

	private addEdge(edge: Edge): void {
		const {a, b, halfWidth} = edge;
		const cell = this.size / TerrainCells;
		// Half a diagonal of a small cell more, for its corners
		const reach = Math.max(this.waterReach, this.landReach + halfWidth) + cell / CellsPerTerrainCell * 1.5;
		const [x0, x1, z0, z1] = [
			Math.min(a[0], b[0]) - reach, Math.max(a[0], b[0]) + reach,
			Math.min(a[1], b[1]) - reach, Math.max(a[1], b[1]) + reach
		].map((v, i) => Math.min(TerrainCells, Math.max(0, i % 2 === 0 ? Math.floor(v / cell) : Math.ceil(v / cell))));

		for (let x = x0; x < x1; x++) {
			for (let z = z0; z < z1; z++) {
				const center = distanceToEdge((x + 0.5) * cell, (z + 0.5) * cell, edge);

				if (center <= reach + cell * Math.SQRT1_2) {
					this.buckets[x * TerrainCells + z].push(edge);
				}
			}
		}
	}

	private static isInArea(x: number, z: number, {rings, min, max}: Area): boolean {
		if (x < min[0] || x > max[0] || z < min[1] || z > max[1]) {
			return false;
		}

		// Holes turn it around once more
		return rings.reduce((inside, ring) => inside !== isInsidePolygon(x, z, ring), false);
	}

	public getEdges(cellX: number, cellZ: number): Edge[] {
		return this.buckets[cellX * TerrainCells + cellZ];
	}

	/** Distance to the bank, positive on water. Exact near a bank; further away just as far as it matters */
	public getDistance(x: number, z: number, edges?: Edge[]): number {
		if (!edges) {
			const [cellX, cellZ] = [x, z].map(v => Math.min(TerrainCells - 1, Math.max(0, Math.floor(v / this.size * TerrainCells))));
			edges = this.getEdges(cellX, cellZ);
		}

		let outline = this.waterReach * 2;
		let line = -Infinity;

		for (const edge of edges) {
			const distance = distanceToEdge(x, z, edge);

			if (edge.halfWidth > 0) {
				const inside = edge.halfWidth - distance;
				line = Math.max(line, inside > 0 ? inside * Math.max(1, this.minLineDepth / edge.halfWidth) : inside);
			} else {
				outline = Math.min(outline, distance);
			}
		}

		return Math.max(line, this.areas.some(area => Shores.isInArea(x, z, area)) ? outline : -outline);
	}
}

/**
 * Triangles along every bank, with the distance at each corner. `position` has x, 0, z
 * @param coarser squares so many times as long and wide, 1, 2 or 4: for a tile in the distance (#948)
 */
export function getShoreTriangles(shores: Shores, coarser: number = 1): {position: number[]; distance: number[]} {
	const position: number[] = [];
	const distance: number[] = [];
	const terrainCell = shores.size / TerrainCells;

	for (let cellX = 0; cellX < TerrainCells; cellX++) {
		for (let cellZ = 0; cellZ < TerrainCells; cellZ++) {
			const edges = shores.getEdges(cellX, cellZ);

			if (edges.length === 0) {
				continue;
			}

			const detail = edges.reduce((max, edge) => Math.max(max, edge.detail), 1);
			const count = CellsPerTerrainCell * detail / coarser;
			const step = terrainCell / count;
			const known = new Float64Array((count + 1) ** 2);

			for (let i = 0; i <= count; i++) {
				for (let j = 0; j <= count; j++) {
					known[i * (count + 1) + j] = shores.getDistance(cellX * terrainCell + i * step, cellZ * terrainCell + j * step, edges);
				}
			}

			const add = (i: number, j: number): void => {
				position.push(cellX * terrainCell + i * step, 0, cellZ * terrainCell + j * step);
				distance.push(known[i * (count + 1) + j]);
			};

			for (let i = 0; i < count; i++) {
				for (let j = 0; j < count; j++) {
					const corners = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]];
					const distances = corners.map(([a, b]) => known[a * (count + 1) + b]);

					if (Math.max(...distances) <= -shores.landReach || Math.min(...distances) >= shores.waterReach) {
						continue;
					}

					const order = (cellX + cellZ) % 2 === 0 ? [0, 1, 2, 0, 2, 3] : [0, 1, 3, 1, 2, 3];

					for (const k of order) {
						add(corners[k][0], corners[k][1]);
					}
				}
			}
		}
	}

	return {position, distance};
}

/** Flowing water further from the bank than `getShoreTriangles` goes: small enough triangles to turn with the river */
export function getRiverTriangles(shores: Shores, isFlowing: (x: number, z: number) => boolean): {position: number[]; distance: number[]} {
	const position: number[] = [];
	const distance: number[] = [];
	const count = TerrainCells * RiverCells;
	const step = shores.size / count;
	const known: number[] = [];

	for (let i = 0; i <= count; i++) {
		for (let j = 0; j <= count; j++) {
			known.push(shores.getDistance(i * step, j * step));
		}
	}

	for (let i = 0; i < count; i++) {
		for (let j = 0; j < count; j++) {
			const corners = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]];
			const distances = corners.map(([a, b]) => known[a * (count + 1) + b]);

			// Where it is not all water a bank is near, and that has its own triangles
			if (Math.min(...distances) <= 0 || Math.max(...distances) < shores.waterReach ||
				!corners.some(([a, b]) => isFlowing(a * step, b * step))) {
				continue;
			}

			// The diagonals of the terrain
			const order = (Math.floor(i / RiverCells) + Math.floor(j / RiverCells)) % 2 === 0 ? [0, 1, 2, 0, 2, 3] : [0, 1, 3, 1, 2, 3];

			for (const k of order) {
				position.push(corners[k][0] * step, 0, corners[k][1] * step);
				distance.push(distances[k]);
			}
		}
	}

	return {position, distance};
}

/** How much of a town it is, 0 to 1, at any point of the tile: above 0.5 there is a house within TownReach */
export function getTownMap(houses: Point[][], size: number, mercatorScale: number): (x: number, z: number) => number {
	const step = size / TownCells;
	const reach = TownReach * mercatorScale;
	const values = new Float32Array((TownCells + 1) ** 2);

	for (const nodes of houses) {
		for (const [x, z] of nodes) {
			for (let i = Math.max(0, Math.ceil((x - reach * 2) / step)); i <= Math.min(TownCells, (x + reach * 2) / step); i++) {
				for (let j = Math.max(0, Math.ceil((z - reach * 2) / step)); j <= Math.min(TownCells, (z + reach * 2) / step); j++) {
					const k = i * (TownCells + 1) + j;
					values[k] = Math.max(values[k], 1 - Math.hypot(i * step - x, j * step - z) / reach / 2);
				}
			}
		}
	}

	return (x, z) => {
		const [i, j] = [x, z].map(v => Math.min(TownCells - 1, Math.max(0, Math.floor(v / step))));
		const [u, v] = [x / step - i, z / step - j];
		const at = (a: number, b: number): number => values[a * (TownCells + 1) + b];

		return (at(i, j) * (1 - v) + at(i, j + 1) * v) * (1 - u) + (at(i + 1, j) * (1 - v) + at(i + 1, j + 1) * v) * u;
	};
}
