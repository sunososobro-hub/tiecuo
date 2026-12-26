import Config from "~/app/Config";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {FringeFlag} from "~/app/three/projectedRuns";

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

/** Asphalt is what crossings and car parks are made of */
const Roads: number[] = [
	ProjectedTextures.Asphalt, ProjectedTextures.AsphaltRoad, ProjectedTextures.AsphaltUnmarkedRoad,
	ProjectedTextures.ConcreteRoad, ProjectedTextures.ConcreteUnmarkedRoad, ProjectedTextures.ConcreteIntersection, ProjectedTextures.WoodRoad,
	ProjectedTextures.DirtRoad, ProjectedTextures.SandRoad
];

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

export function getLand(textureId: number): Land {
	// The ragged edge of an area and the paint on a road lie over something else
	if ((textureId >= FringeFlag && textureId !== ProjectedTextures.Shore) || textureId === ProjectedTextures.RoadPaint) {
		return null;
	}

	if (Roads.includes(textureId)) {
		return Land.Road;
	}

	// Forest floor is what scrub stands on
	return textureId === ProjectedTextures.Grass || textureId === ProjectedTextures.ForestFloor ? Land.Open : Land.Taken;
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

/** The triangles on the ground of a tile, small enough to keep: the graphics card has the only other copy */
export interface PackedLand {
	/** Three times x and z for each triangle: hundredths of a cell, starting `PackedMargin` cells outside the tile */
	corners: Uint16Array;
	lands: Uint8Array;
}

const PackedMargin = 256;
const PackedSteps = 65535 / (Cells + PackedMargin * 2);

export function packLand(positions: Float32Array, textureIds: Uint8Array): PackedLand {
	const all = Array.from({length: textureIds.length / 3}, (_, i) => getLand(textureIds[i * 3]));
	const count = all.filter(land => land !== null).length;
	const corners = new Uint16Array(count * 6);
	const lands = new Uint8Array(count);
	const pack = (meters: number): number =>
		Math.max(0, Math.min(65535, Math.round((meters / CellSize + PackedMargin) * PackedSteps)));
	let next = 0;

	all.forEach((land, i) => {
		if (land !== null) {
			for (let corner = 0; corner < 3; corner++) {
				corners[next * 6 + corner * 2] = pack(positions[(i * 3 + corner) * 3]);
				corners[next * 6 + corner * 2 + 1] = pack(positions[(i * 3 + corner) * 3 + 2]);
			}

			lands[next++] = land;
		}
	});

	return {corners, lands};
}

/** The land of one tile as cells, row by row from the south, west to east. What comes later covers what came before; `mask`: houses and roads, 0 to 1 */
export function *drawLand(mask: Float32Array, {corners, lands}: PackedLand): Generator<void, Uint8Array> {
	const cells = new Uint8Array(Cells * Cells);
	const draw = (source: ArrayLike<number>, i: number, scale: number, offset: number, land: Land): void => fillTriangle(
		cells, Cells, land,
		source[i] * scale - offset, source[i + 1] * scale - offset, source[i + 2] * scale - offset,
		source[i + 3] * scale - offset, source[i + 4] * scale - offset, source[i + 5] * scale - offset
	);

	for (let i = 0; i < mask.length / 6; i++) {
		draw(mask, i * 6, Cells, 0, Land.Built);

		if (i % TrianglesAtOnce === TrianglesAtOnce - 1) {
			yield;
		}
	}

	yield;

	for (let i = 0; i < lands.length; i++) {
		draw(corners, i * 6, 1 / PackedSteps, PackedMargin, lands[i]);

		if (i % TrianglesAtOnce === TrianglesAtOnce - 1) {
			yield;
		}
	}

	return cells;
}

/** For every cell of a square the distance to the nearest one that is marked, in cells and exact (Felzenszwalb and Huttenlocher) */
export function getDistances(isMarked: Uint8Array, side: number): Float32Array {
	const far = 1e6;
	const result = new Float32Array(side * side);
	const line = new Float64Array(side);
	const places = new Int32Array(side);
	const starts = new Float64Array(side + 1);

	const transform = (offset: number, step: number): void => {
		let last = 0;

		for (let i = 0; i < side; i++) {
			line[i] = result[offset + i * step];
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

			result[offset + i * step] = (i - places[k]) ** 2 + line[places[k]];
		}
	};

	for (let i = 0; i < result.length; i++) {
		result[i] = isMarked[i] ? 0 : far;
	}

	for (let i = 0; i < side; i++) {
		transform(i, side);
	}

	for (let i = 0; i < side; i++) {
		transform(i * side, 1);
	}

	return result.map(Math.sqrt);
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

	public constructor(private readonly getHeight: (x: number, z: number) => number) {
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

	/** Changes when the land or its height does. False where nothing is known yet */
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

		if (old && now - old.lookedAt < LookAgain) {
			return old;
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

		const block = {stamp, lookedAt: now, ...this.measureDistances(x0, z0), steep: this.measureSteepness(x0, z0)};

		// Those left behind long ago
		if (this.blocks.size > 200) {
			for (const [other, {lookedAt}] of this.blocks) {
				if (now - lookedAt > LookAgain * 20) {
					this.blocks.delete(other);
				}
			}
		}

		this.blocks.set(key, block);

		return block;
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

	private measureDistances(x0: number, z0: number): {road: Float32Array; built: Float32Array} {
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

		const crop = (marked: Uint8Array): Float32Array => {
			const out = new Float32Array(BlockCells * BlockCells).fill(FarthestEdge);

			// Open country has none
			if (!marked.includes(1)) {
				return out;
			}

			const outside = getDistances(marked, side);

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

		return {road: crop(isRoad), built: crop(isBuilt)};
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
