import Config from "~/app/Config";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {FringeFlag} from "~/app/three/projectedRuns";
import {getPictureMaterial} from "~/app/three/pictureMaterials";
import type DitchClear from "~/app/three/ditchClear";
import type {GroundPiece} from "~/app/three/grassLand";

/** What the map says lies on a spot. Where the wood stands is known elsewhere, see `forestRoom.ts` */
export enum Land {
	/** Nothing drawn, or grass and scrub */
	Open,
	Road,
	/** Houses */
	Built,
	/** Water, fields, yards, pitches, paths, rails: nothing grows by itself */
	Taken
}

/** Cells along each side of a tile: 0.6 m each */
export const Cells = 1024;
const CellSize = Config.TileSize / Cells;
/** Distances are worked out in squares this big, meters */
export const BlockSize = 48;
/** Farther from a road than this nobody asks. Meters */
export const FarthestEdge = 44;
/** Heights are read this far apart to see how steep the land is around a place. Meters */
const HeightStep = 8;
const HeightMargin = 2;
const HeightNodes = BlockSize / HeightStep + 1 + HeightMargin * 2;
/** A block is looked at again after so many milliseconds: tiles and heights arrive bit by bit */
const LookAgain = 900;
/** Heights along each side of a block that tell whether the land has changed */
const StampSteps = 6;
/** Triangles that are drawn before the game gets a turn */
const TrianglesAtOnce = 1500;
/** The same for the lines of cells that distances are worked out along */
const LinesAtOnce = 80;
/** Shrubs and long grass of the banks keep so far from a ditch, meters: they reach farther than a tuft of the meadow */
const DitchReach = 0.6;

/** By the material of the picture, see `pictureMaterials.ts`. Null: what lies under it counts */
export function getLand(textureId: number): Land {
	// The ragged edge of an area lies over something else
	if (textureId >= FringeFlag && textureId !== ProjectedTextures.Shore) {
		return null;
	}

	const {material, use} = getPictureMaterial(textureId) ?? {material: null};

	// So does the paint on a road
	if (use === 'paint') {
		return null;
	}

	if (use === 'road') {
		return Land.Road;
	}

	// Forest floor is what scrub stands on
	return material === 'grass' || material === 'forest_floor' ? Land.Open : Land.Taken;
}

/** All cells whose middle lies in a triangle of x (north) and z (east), in cells */
export function fillTriangle(
	cells: Uint8Array, side: number, value: number,
	ax: number, az: number, bx: number, bz: number, cx: number, cz: number
): void {
	const first = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
	const last = Math.min(side - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));

	for (let row = first; row <= last; row++) {
		const x = row + 0.5;
		let from = Infinity;
		let to = -Infinity;

		for (const [px, pz, qx, qz] of [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]]) {
			if (px !== qx && x >= Math.min(px, qx) && x <= Math.max(px, qx)) {
				const z = pz + (qz - pz) * (x - px) / (qx - px);

				from = Math.min(from, z);
				to = Math.max(to, z);
			}
		}

		const start = Math.max(0, Math.ceil(from - 0.5));
		const end = Math.min(side - 1, Math.floor(to - 0.5));

		if (start <= end) {
			cells.fill(value, row * side + start, row * side + end + 1);
		}
	}
}

/**
 * The land of one tile as cells, row by row from the south, west to east. What comes later covers what came before
 * @param mask houses and roads, triangles of x and z from 0 to 1
 * @param ground what the map has on the ground there, see `ThreePart.addTile`
 * @param ditches nothing grows in or beside them
 */
export function *drawLand(mask: Float32Array, ground: GroundPiece[], ditches: DitchClear | null = null): Generator<void, Uint8Array> {
	const cells = new Uint8Array(Cells * Cells);

	for (let i = 0; i < mask.length; i += 6) {
		fillTriangle(
			cells, Cells, Land.Built, mask[i] * Cells, mask[i + 1] * Cells, mask[i + 2] * Cells,
			mask[i + 3] * Cells, mask[i + 4] * Cells, mask[i + 5] * Cells
		);

		if (i % (TrianglesAtOnce * 6) === (TrianglesAtOnce - 1) * 6) {
			yield;
		}
	}

	yield;

	for (const {position, normalId, offset: [dx, dz] = [0, 0]} of ground) {
		for (let i = 0; i < normalId.length / 4; i += 3) {
			const land = getLand(normalId[i * 4 + 3]);
			const p = i * 3;

			if (land !== null) {
				fillTriangle(
					cells, Cells, land, (position[p] - dx) / CellSize, (position[p + 2] - dz) / CellSize,
					(position[p + 3] - dx) / CellSize, (position[p + 5] - dz) / CellSize,
					(position[p + 6] - dx) / CellSize, (position[p + 8] - dz) / CellSize
				);
			}

			if (i % (TrianglesAtOnce * 3) === (TrianglesAtOnce - 1) * 3) {
				yield;
			}
		}
	}

	ditches?.forEachNear(CellSize, DitchReach, (row, column) => {
		if (row >= 0 && column >= 0 && row < Cells && column < Cells && cells[row * Cells + column] === Land.Open) {
			cells[row * Cells + column] = Land.Taken;
		}
	});

	return cells;
}

/** All steps of a piece of work at once */
export function finish<T>(steps: Generator<void, T>): T {
	for (;;) {
		const step = steps.next();

		if (step.done === true) {
			return step.value;
		}
	}
}

/**
 * For every cell of a square the distance to the nearest one that is marked, in cells and exact (Felzenszwalb and Huttenlocher)
 * @param margin rows at both ends that nobody asks for: they count as marked or not, but what comes out for them is of no use
 */
export function *getDistances(isMarked: Uint8Array, side: number, margin: number = 0): Generator<void, Float32Array> {
	const far = 1e6;
	const result = new Float32Array(side * side);
	const line = new Float64Array(side);
	const places = new Int32Array(side);
	const starts = new Float64Array(side + 1);
	const end = side - margin;

	// Across the rows it is only counting, down and up again
	const steps = new Int32Array(side).fill(side);

	for (let row = 0; row < end; row++) {
		for (let i = 0, at = row * side; i < side; i++, at++) {
			steps[i] = isMarked[at] ? 0 : steps[i] + 1;
			result[at] = steps[i];
		}
	}

	yield;
	steps.fill(side);

	for (let row = side - 1; row >= margin; row--) {
		for (let i = 0, at = row * side; i < side; i++, at++) {
			steps[i] = isMarked[at] ? 0 : steps[i] + 1;

			if (row < end) {
				const nearest = Math.min(result[at], steps[i]);

				// so many steps are only counted where nothing is marked
				result[at] = nearest >= side ? far : nearest * nearest;
			}
		}
	}

	yield;

	for (let row = margin; row < end; row++) {
		const offset = row * side;
		let last = 0;

		for (let i = 0; i < side; i++) {
			line[i] = result[offset + i];
		}

		places[0] = 0;
		starts[0] = -Infinity;
		starts[1] = Infinity;

		for (let i = 1; i < side; i++) {
			let start: number;

			do {
				const place = places[last];

				start = (line[i] + i * i - line[place] - place * place) / (2 * (i - place));
			} while (start <= starts[last] && --last >= 0);

			places[++last] = i;
			starts[last] = start;
			starts[last + 1] = Infinity;
		}

		for (let i = 0, k = 0; i < side; i++) {
			while (starts[k + 1] < i) {
				++k;
			}

			result[offset + i] = Math.sqrt((i - places[k]) ** 2 + line[places[k]]);
		}

		if ((row - margin) % LinesAtOnce === LinesAtOnce - 1) {
			yield;
		}
	}

	return result;
}

interface Block {
	stamp: string;
	lookedAt: number;
	/** Meters to the nearest road and to the nearest road or house, for each cell of the block */
	road: Float32Array;
	built: Float32Array;
	/** The steepest slope within a few meters, one number for every `HeightStep` */
	steep: Float32Array;
}

const BlockCells = Math.ceil(BlockSize / CellSize) + 1;
const MarginCells = Math.ceil(FarthestEdge / CellSize);

/** Tiles, distances to roads and steepness around the camera. Places are Mercator meters: x north, z east */
export default class LandCover {
	private readonly tiles: Map<string, {id: number; cells: Uint8Array}> = new Map();
	private readonly blocks: Map<string, Block> = new Map();
	/** Blocks that are being measured */
	private readonly pending: Set<string> = new Set();

	/** @param later does the steps of measuring the block around a place when there is time: walking into new land asks for many at once */
	public constructor(
		private readonly getHeight: (x: number, z: number) => number,
		private readonly later: (work: () => Generator<void, void>, x: number, z: number) => void = (work): void => finish(work())
	) {
	}

	private static getKey(x: number, z: number): string {
		return `${Math.floor(x / Config.TileSize)},${Math.floor(z / Config.TileSize)}`;
	}

	/** @param x, z a place in the tile, its middle for example */
	public setTile(x: number, z: number, id: number, cells: Uint8Array): void {
		this.tiles.set(LandCover.getKey(x, z), {id, cells});
	}

	public removeTile(x: number, z: number): void {
		this.tiles.delete(LandCover.getKey(x, z));
	}

	public hasTile(x: number, z: number): boolean {
		return this.tiles.has(LandCover.getKey(x, z));
	}

	public getLand(x: number, z: number): Land {
		const tile = this.tiles.get(LandCover.getKey(x, z));

		if (!tile) {
			return Land.Taken;
		}

		const row = Math.floor(x / CellSize) % Cells;
		const column = Math.floor(z / CellSize) % Cells;

		return tile.cells[(row + Cells) % Cells * Cells + (column + Cells) % Cells];
	}

	/** Changes when the land or its height does, once that is measured. False where nothing is known yet */
	public getState(x: number, z: number, now: number): string | false {
		const block = this.getBlock(x, z, now);

		return block ? block.stamp : false;
	}

	/** Meters to the nearest road, a little less than 0 on its rim and much less in the middle. No more than `FarthestEdge` */
	public getRoadDistance(x: number, z: number): number {
		return this.read('road', x, z);
	}

	/** The same for roads and houses */
	public getBuiltDistance(x: number, z: number): number {
		return this.read('built', x, z);
	}

	/** Rise per meter of the steepest slope within about ten meters */
	public getSteepness(x: number, z: number): number {
		const block = this.blocks.get(this.getBlockKey(x, z));

		if (!block) {
			return 0;
		}

		const side = BlockSize / HeightStep + 1;
		const u = (x / BlockSize - Math.floor(x / BlockSize)) * (side - 1);
		const v = (z / BlockSize - Math.floor(z / BlockSize)) * (side - 1);
		const [i, j] = [Math.min(side - 2, Math.floor(u)), Math.min(side - 2, Math.floor(v))];
		const at = (a: number, b: number): number => block.steep[a * side + b];

		return (at(i, j) * (j + 1 - v) + at(i, j + 1) * (v - j)) * (i + 1 - u) +
			(at(i + 1, j) * (j + 1 - v) + at(i + 1, j + 1) * (v - j)) * (u - i);
	}

	private getBlockKey(x: number, z: number): string {
		return `${Math.floor(x / BlockSize)},${Math.floor(z / BlockSize)}`;
	}

	private read(field: 'road' | 'built', x: number, z: number): number {
		const block = this.blocks.get(this.getBlockKey(x, z));

		if (!block) {
			return FarthestEdge;
		}

		const row = Math.floor(x / CellSize) - Math.floor(Math.floor(x / BlockSize) * BlockSize / CellSize);
		const column = Math.floor(z / CellSize) - Math.floor(Math.floor(z / BlockSize) * BlockSize / CellSize);

		return block[field][row * BlockCells + column];
	}

	private getBlock(x: number, z: number, now: number): Block | null {
		const key = this.getBlockKey(x, z);
		const old = this.blocks.get(key);

		if (this.pending.has(key) || old && now - old.lookedAt < LookAgain) {
			return old ?? null;
		}

		const x0 = Math.floor(x / BlockSize) * BlockSize;
		const z0 = Math.floor(z / BlockSize) * BlockSize;
		const stamp = this.getStamp(x0, z0);

		if (stamp === null) {
			return null;
		}

		if (old?.stamp === stamp) {
			old.lookedAt = now;
			return old;
		}

		this.pending.add(key);
		this.later(() => this.measure(key, stamp, x0, z0, now), x, z);

		return this.blocks.get(key) ?? null;
	}

	private *measure(key: string, stamp: string, x0: number, z0: number, now: number): Generator<void, void> {
		try {
			const steep = this.measureSteepness(x0, z0);

			yield;

			const distances = yield *this.measureDistances(x0, z0);

			this.blocks.set(key, {stamp, lookedAt: now, ...distances, steep});
		} finally {
			this.pending.delete(key);
		}

		// Those left behind long ago
		if (this.blocks.size > 200) {
			for (const [other, {lookedAt}] of this.blocks) {
				if (now - lookedAt > LookAgain * 20) {
					this.blocks.delete(other);
				}
			}
		}

	}

	private getStamp(x0: number, z0: number): string | null {
		const parts: (string | number)[] = [];
		let isKnown = false;

		for (const dx of [0, 1]) {
			for (const dz of [0, 1]) {
				isKnown ||= this.hasTile(x0 + dx * (BlockSize - 0.01), z0 + dz * (BlockSize - 0.01));
				parts.push(this.tiles.get(LandCover.getKey(
					x0 - FarthestEdge + dx * (BlockSize + FarthestEdge * 2),
					z0 - FarthestEdge + dz * (BlockSize + FarthestEdge * 2)
				))?.id ?? '-');
			}
		}

		if (!isKnown) {
			return null;
		}

		// Close enough together to notice a road that has been cut into the slope (#290)
		for (let i = 0; i <= StampSteps; i++) {
			for (let j = 0; j <= StampSteps; j++) {
				const height = this.getHeight(x0 + i / StampSteps * BlockSize, z0 + j / StampSteps * BlockSize);

				if (height === null) {
					return null;
				}

				parts.push(height.toFixed(2));
			}
		}

		return parts.join();
	}

	private *measureDistances(x0: number, z0: number): Generator<void, {road: Float32Array; built: Float32Array}> {
		const side = BlockCells + MarginCells * 2;
		const isRoad = new Uint8Array(side * side);
		const isBuilt = new Uint8Array(side * side);

		// Cells of the whole world, so that a row runs through one tile after the other
		const top = Math.floor(x0 / CellSize) - MarginCells;
		const left = Math.floor(z0 / CellSize) - MarginCells;

		for (let i = 0; i < side; i++) {
			const row = top + i;
			const tileRow = Math.floor(row / Cells);

			for (let j = 0; j < side;) {
				const column = left + j;
				const tileColumn = Math.floor(column / Cells);
				const cells = this.tiles.get(`${tileRow},${tileColumn}`)?.cells;
				const end = Math.min(side, (tileColumn + 1) * Cells - left);
				const first = (row - tileRow * Cells) * Cells + column - tileColumn * Cells - j;

				for (; j < end; j++) {
					const land = cells ? cells[first + j] : Land.Open;

					if (land === Land.Road) {
						isRoad[i * side + j] = isBuilt[i * side + j] = 1;
					} else if (land === Land.Built) {
						isBuilt[i * side + j] = 1;
					}
				}
			}
		}

		const crop = function *(marked: Uint8Array): Generator<void, Float32Array> {
			const out = new Float32Array(BlockCells * BlockCells).fill(FarthestEdge);

			// Open country has none
			if (!marked.includes(1)) {
				return out;
			}

			const outside = yield *getDistances(marked, side, MarginCells);

			for (let i = 0; i < BlockCells; i++) {
				for (let j = 0; j < BlockCells; j++) {
					const at = (i + MarginCells) * side + j + MarginCells;
					// The edge lies between two cells. Of a road only the outermost cells matter to anybody
					const isRim = !(marked[at - 1] && marked[at + 1] && marked[at - side] && marked[at + side]);
					const cells = marked[at] ? (isRim ? -0.5 : -5) : outside[at] - 0.5;

					out[i * BlockCells + j] = Math.min(FarthestEdge, cells * CellSize);
				}
			}

			return out;
		};

		yield;

		return {road: yield *crop(isRoad), built: yield *crop(isBuilt)};
	}

	private measureSteepness(x0: number, z0: number): Float32Array {
		const side = BlockSize / HeightStep + 1;
		const heights = new Float32Array(HeightNodes ** 2);
		const slopes = new Float32Array(HeightNodes ** 2);
		const out = new Float32Array(side * side);

		for (let i = 0; i < HeightNodes; i++) {
			for (let j = 0; j < HeightNodes; j++) {
				heights[i * HeightNodes + j] = this.getHeight(
					x0 + (i - HeightMargin) * HeightStep, z0 + (j - HeightMargin) * HeightStep
				) ?? 0;
			}
		}

		for (let i = 1; i < HeightNodes - 1; i++) {
			for (let j = 1; j < HeightNodes - 1; j++) {
				const at = i * HeightNodes + j;

				slopes[at] = Math.hypot(
					heights[at + HeightNodes] - heights[at - HeightNodes], heights[at + 1] - heights[at - 1]
				) / (HeightStep * 2);
			}
		}

		for (let i = 0; i < side; i++) {
			for (let j = 0; j < side; j++) {
				for (const di of [-1, 0, 1]) {
					for (const dj of [-1, 0, 1]) {
						const slope = slopes[(i + HeightMargin + di) * HeightNodes + j + HeightMargin + dj];

						out[i * side + j] = Math.max(out[i * side + j], slope);
					}
				}
			}
		}

		return out;
	}
}
