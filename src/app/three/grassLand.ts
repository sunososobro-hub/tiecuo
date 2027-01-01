import {ProjectedTextures as T} from "~/lib/tile-processing/tile3d/textures";
import {FringeFlag} from "~/app/three/projectedRuns";
import {isUnderBlock} from "~/app/three/pavedBlocks";

// Where the blades of grass stand (#223). The ground is drawn green by the shader in materials.ts; the same noise is
// worked out here once more, so that the blades grow where the picture under them is green and leave out what is trodden bare

/** `groundHash` of groundNodes.ts, 0 to 1 for whole numbers */
export function groundHash(x: number, y: number): number {
	const mixed = Math.imul(x, 1597334673) ^ Math.imul(y, 3812015801);

	return (Math.imul(mixed, 1597334673) >>> 8) / 16777215;
}

/** `groundNoise` of groundNodes.ts */
export function groundNoise(x: number, y: number): number {
	const [i, j] = [Math.floor(x), Math.floor(y)];
	const [u, v] = [x - i, y - j].map(f => f * f * (3 - 2 * f));
	const below = groundHash(i, j) * (1 - u) + groundHash(i + 1, j) * u;
	const above = groundHash(i, j + 1) * (1 - u) + groundHash(i + 1, j + 1) * u;

	return below * (1 - v) + above * v;
}

export const smooth = (a: number, b: number, x: number): number => {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));

	return t * t * (3 - 2 * t);
};

/** How much there is, 0 to 1, and how tall it is, 1 for knee-high tufts of a meadow */
export interface Growth {
	density: number;
	scale: number;
}

export const Bare: Growth = {density: 0, scale: 0};

const bend = (x: number, z: number): [number, number] => (
	[x + groundNoise(x / 27 + 3, z / 27 + 3) * 5, z + groundNoise(x / 48 + 9, z / 48 + 9) * 5]
);

/** 0 to 1: straw where the ground is yellow. Meters in the pattern of the ground, as all places below */
export function getStraw(x: number, z: number): number {
	const [bx, bz] = bend(x, z);

	return smooth(0.25, 0.75, groundNoise(bx / 29 + 17, bz / 29 + 17));
}

/** Open land: `cover` in the shader of the terrain, 0 to 0.85 */
export function getCover(x: number, z: number): number {
	const [bx, bz] = bend(x, z);
	const patchy = groundNoise(bx / 11, bz / 11) * 0.55 + groundNoise(bx / 3.7 + 40, bz / 3.7 + 40) * 0.3 +
		groundNoise(x / 1.1 + 80, z / 1.1 + 80) * 0.15;
	const trodden = smooth(0.35, 0.8, groundNoise(bx / 16 + 61, bz / 16 + 61) * 0.7 + groundNoise(x / 2.3 + 12, z / 2.3 + 12) * 0.3);

	return smooth(0.25, 0.75, patchy) * (1 - 0.6 * trodden) * 0.85;
}

/** Grass comes in clumps a step or two across, 0 to 1 */
export const getClump = (x: number, z: number): number => (
	smooth(0.35, 0.7, groundNoise(x / 1.3 + 7, z / 1.3 + 90) * 0.7 + groundNoise(x / 0.5 + 31, z / 0.5 + 13) * 0.3)
);

/** Whether weeds like it on built-up land: `weeds` in `groundYard` */
export const getWeeds = (x: number, z: number): number => (
	groundNoise(x / 5.5 + 11, z / 5.5 + 11) * 0.65 + groundNoise(x / 1.3 + 60, z / 1.3 + 60) * 0.35
);

/**
 * The joints of the concrete before houses and on quays, as partmoor `groundYard` is told to draw them (partmoor#153): slabs of
 * `size` meters, faint (`dark`), broken here and there (`gaps`), a crack across a few slabs, hardly a shade from slab to slab
 */
export const YardJoints = {size: 3.6, dark: 0.25, gaps: 0.35, cracks: 0.15, shade: 0.04};

/** Meters to the nearest joint between two slabs of concrete */
export function getJointDistance(x: number, z: number): number {
	return YardJoints.size / 2 - Math.max(acrossSlab(x), acrossSlab(z));
}

const acrossSlab = (v: number): number => Math.abs(v / YardJoints.size - Math.floor(v / YardJoints.size) - 0.5) * YardJoints.size;

/** How much of the nearest joint is there, 0 where it is broken off to 1: the gaps of `groundYard` */
export function getJointKeep(x: number, z: number): number {
	const line = (v: number): number => Math.floor(v / YardJoints.size + 0.5);
	const noise = acrossSlab(x) > acrossSlab(z) ? groundNoise(z / 1.3, line(x) * 7) : groundNoise(x / 1.3, line(z) * 7 + 3);

	return smooth(YardJoints.gaps - 0.1, YardJoints.gaps + 0.1, noise * 0.8 + 0.1);
}

/** Weeds of the concrete stand in the joints, and thicker and taller where nobody steps: along walls, poles and the edge of the road */
function getYardGrowth(x: number, z: number, isAtEdge: () => boolean, lot: number): Growth {
	const weeds = getWeeds(x, z);
	const most = smooth(0.42, 0.6, weeds) * 0.9;

	if (most <= lot) {
		return Bare;
	}

	const joint = getJointDistance(x, z) < 0.1 ? smooth(0.5, 0.66, weeds) * getJointKeep(x, z) : 0;

	return isAtEdge() ?
		{density: most, scale: 0.5 + smooth(0.45, 0.8, weeds) * 0.7} :
		{density: joint, scale: 0.3 + 0.25 * smooth(0.5, 0.8, weeds)};
}

/** Land with a name on the map that is grass, and how it is kept */
const Lawns: Record<number, Growth> = {
	[T.Grass]: {density: 0.75, scale: 0.9},
	[T.Garden]: {density: 0.75, scale: 0.6},
	[T.ManicuredGrass]: {density: 0.9, scale: 0.38},
	[T.Soil]: {density: 0.15, scale: 0.8},
	[T.Gravel]: {density: 0.05, scale: 0.6}
};
const Paved: number[] = [T.Pavement, T.Cobblestone, T.Concrete];

/**
 * @param texture what the map has there (`GroundIndex`), or -1 for open land
 * @param usage how built up it is, 0 to 1, from `BuiltUpLand`
 * @param isAtEdge a wall, a pole or a road within reach: asked only where it matters
 * @param lot whoever needs no density up to this gets none
 * @param usageAt the usage the ground is drawn with, `dx` and `dz` meters away: paving blocks are laid by their middle
 */
export function getGrowth(x: number, z: number, texture: number, usage: number, isAtEdge: () => boolean, lot: number = 0,
	usageAt: (dx: number, dz: number) => number = (): number => usage): Growth {
	if (texture >= 0) {
		if (Paved.includes(texture)) {
			return getYardGrowth(x, z, isAtEdge, lot);
		}

		const lawn = Lawns[texture] ?? Bare;

		return lawn === Bare ? Bare : {density: lawn.density, scale: lawn.scale * (0.8 + 0.4 * getClump(x, z))};
	}

	const cover = getCover(x, z);
	const clump = getClump(x, z);
	/** In the middle of a clump it is thick and tall, between them short and sparse */
	const wild: Growth = {density: Math.min(1, cover * (0.25 + 1.3 * clump)), scale: 0.45 + 0.35 * cover + 0.6 * clump};

	if (usage <= 0) {
		return wild;
	}

	// `reach` of the shader: blocks of concrete by the house (pavedBlocks.ts), then earth and gravel with less and less room for grass
	const ragged = (groundNoise(x / 2.9 + 23, z / 2.9 + 23) - 0.5) * 0.3 + (groundNoise(x / 0.8 + 70, z / 0.8 + 70) - 0.5) * 0.14;
	const reach = usage + ragged * (1 - smooth(0.85, 1, usage));

	if (isUnderBlock(x, z, usageAt)) {
		return getYardGrowth(x, z, isAtEdge, lot);
	}

	return {
		density: Math.max(wild.density * (1 - 0.75 * smooth(0, 0.6, reach)), smooth(0.5, 0.7, getWeeds(x, z)) * 0.6 * clump),
		scale: wild.scale
	};
}

const CellSize = 8;
/** More vertices than one piece has */
const PieceSize = 2 ** 24;

/** Triangles that lie on the ground, three vertices each */
export interface GroundPiece {
	/** x, y, z, all moved by `offset` (x, z) from the coordinates of the tile */
	position: Float32Array;
	offset?: [x: number, z: number];
	uv: Float32Array;
	/** Four bytes for each vertex, the last one is the texture (`packGround`) */
	normalId: Uint8Array;
}

/** Finds what of the map lies on the ground at a place: the last of the triangles there covers the others */
export class GroundIndex {
	private readonly cells: Map<number, number[]> = new Map();

	private constructor(private readonly pieces: GroundPiece[]) {
	}

	/** A few hundred triangles in each step. @param pieces the later ones lie on top */
	public static *build(pieces: GroundPiece[]): Generator<void, GroundIndex> {
		const index = new GroundIndex(pieces);

		for (const [n, {normalId}] of pieces.entries()) {
			for (let i = 0; i < normalId.length / 4; i += 3) {
				if (normalId[i * 4 + 3] !== T.RoadPaint && normalId[i * 4 + 3] !== T.RedPaint) {
					index.insert(n, i);
				}

				if (i % 1500 === 1497) {
					yield;
				}
			}
		}

		return index;
	}

	private insert(piece: number, first: number): void {
		const {position, offset: [dx, dz] = [0, 0]} = this.pieces[piece];
		const p = first * 3;
		const ax = position[p] - dx, az = position[p + 2] - dz, bx = position[p + 3] - dx;
		const bz = position[p + 5] - dz, cx = position[p + 6] - dx, cz = position[p + 8] - dz;

		for (let i = Math.floor(Math.min(ax, bx, cx) / CellSize); i <= Math.floor(Math.max(ax, bx, cx) / CellSize); i++) {
			for (let j = Math.floor(Math.min(az, bz, cz) / CellSize); j <= Math.floor(Math.max(az, bz, cz) / CellSize); j++) {
				const key = i * 4096 + j;

				if (!this.cells.has(key)) {
					this.cells.set(key, []);
				}

				this.cells.get(key).push(piece * PieceSize + first);
			}
		}
	}

	/** The texture there, or -1. x, z in the coordinates of the tile, px, pz in the pattern of the ground */
	public getTexture(x: number, z: number, px: number, pz: number): number {
		const triangles = this.cells.get(Math.floor(x / CellSize) * 4096 + Math.floor(z / CellSize)) ?? [];

		for (let n = triangles.length - 1; n >= 0; n--) {
			const first = triangles[n] % PieceSize;
			const {position, uv, normalId, offset} = this.pieces[Math.floor(triangles[n] / PieceSize)];
			const dx = offset ? offset[0] : 0, dz = offset ? offset[1] : 0;
			// No lists: this is asked thousands of times
			const p = first * 3;
			const ax = position[p] - dx, az = position[p + 2] - dz, bx = position[p + 3] - dx;
			const bz = position[p + 5] - dz, cx = position[p + 6] - dx, cz = position[p + 8] - dz;
			const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
			const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
			const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;

			if (!(u >= 0 && v >= 0 && u + v <= 1)) {
				continue;
			}

			const id = normalId[first * 4 + 3];
			const across = uv[first * 2] * u + uv[first * 2 + 2] * v + uv[first * 2 + 4] * (1 - u - v);

			// The water ends at the bank, and the edge of an area is ragged: `getWater` and `isOutsideFringe` in materials.ts
			if (id === T.Shore ? across < 0 : id >= FringeFlag && Math.abs(across * 2 - 1) > smooth(0.22, 0.78, getFringePatches(px, pz))) {
				continue;
			}

			return id !== T.Shore && id >= FringeFlag ? id - FringeFlag : id;
		}

		return -1;
	}
}

const getFringePatches = (x: number, z: number): number => (
	groundNoise(x / 2.6 + 31, z / 2.6 + 31) * 0.55 + groundNoise(x / 0.9 + 5, z / 0.9 + 5) * 0.3 + groundNoise(x / 0.3, z / 0.3) * 0.15
);
