/** ?debug: what the ground is at a place, worked out on the processor as the shaders do it (#458) */
import {TerrainKind} from "./groundCatalog";
import {SeaLevelFlag} from "../../lib/tile-processing/tile3d/shoreNumbers";

/** `groundHash` of groundNodes.ts */
function hash(x: number, y: number): number {
	const n = Math.imul(Math.imul(x, 1597334673) ^ Math.imul(y, 3812015801 | 0), 1597334673);

	return (n >>> 8) / 16777215;
}

/** `groundNoise` of groundNodes.ts */
export function noise(x: number, y: number): number {
	const [ix, iy] = [Math.floor(x), Math.floor(y)];
	const [u, v] = [x - ix, y - iy].map(f => f * f * (3 - 2 * f));
	const top = hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u;
	const bottom = hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u;

	return top * (1 - v) + bottom * v;
}

const smooth = (from: number, to: number, value: number): number => {
	const t = Math.min(1, Math.max(0, (value - from) / (to - from)));

	return t * t * (3 - 2 * t);
};

/**
 * x, z: the place in the pattern of the shaders, meters. usage: how built up, 0 to 1. slope: rise per meter.
 * room: meters to the nearest open place, see forestRoom.ts. bare: the share of rock and snow
 */
export function groundKindAt(x: number, z: number, usage: number, slope: number, room: number, bare = 0): TerrainKind {
	const ragged = (noise(x / 2.9 + 23, z / 2.9 + 23) - 0.5) * 0.3 + (noise(x / 0.8 + 70, z / 0.8 + 70) - 0.5) * 0.14;
	const reach = usage > 0 ? usage + ragged * (1 - smooth(0.85, 1, usage)) : 0;
	const steepness = slope + (noise(x / 13 + 27, z / 13 + 27) - 0.5) * 0.35 + (noise(x / 3.1 + 51, z / 3.1 + 51) - 0.5) * 0.15;
	const steep = smooth(0.45, 1.1, steepness) * (1 - smooth(0.75, 0.95, usage));

	// No wood on a wall
	if (smooth(-0.2, 2.5, room) * (1 - bare) > 0.5 && steep <= 0.5) {
		return 'forest';
	}

	if (steep > 0.5) {
		return 'steep';
	}

	if (reach > 0.625) {
		return 'apron';
	}

	return reach > 0.3 ? 'band' : 'natural';
}

/** The corners of triangles with x, height, z each; the texture id is the last of four bytes of each corner */
export interface GroundArrays {
	position: ArrayLike<number>;
	normalId: ArrayLike<number>;
	uv?: ArrayLike<number>;
	/** What the positions were moved by, see `GroundPiece` */
	offset?: [x: number, z: number];
}

/**
 * The triangle drawn over a place: the highest, and of those of one height the last, which is drawn over the others.
 * Standing things (walls of fences) have no area seen from above and are never found.
 * `ground`: the height of the ground there. The sea lies level (see `levelSea`), so under a quay it is not seen (#1173)
 */
export function findTriangle(list: GroundArrays[], x: number, z: number, isDrawn: (id: number, u: number) => boolean = (): boolean => true,
	ground: number = 0):
	{id: number; height: number} | null {
	let found: {id: number; height: number} = null;

	for (const {position: p, normalId, uv, offset: [dx, dz] = [0, 0]} of list) {
		const [fromX, fromZ] = [x + dx, z + dz];

		for (let i = 0; i + 8 < p.length; i += 9) {
			const [ax, az, bx, bz, cx, cz] = [p[i] - fromX, p[i + 2] - fromZ, p[i + 3] - fromX, p[i + 5] - fromZ, p[i + 6] - fromX, p[i + 8] - fromZ];
			const u = bx * cz - bz * cx;
			const v = cx * az - cz * ax;
			const w = ax * bz - az * bx;
			const sum = u + v + w;

			if (Math.abs(sum) < 1e-6 || !((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0))) {
				continue;
			}

			let height = (u * p[i + 1] + v * p[i + 4] + w * p[i + 7]) / sum;

			if (height > SeaLevelFlag / 2) {
				// The sea, or a river: one flag for each
				height -= Math.round(height / SeaLevelFlag) * SeaLevelFlag + ground;

				if (height < -0.05) {
					continue;
				}
			}

			const id = normalId[i / 3 * 4 + 3];
			const j = i / 3 * 2;
			const across = uv ? (u * uv[j] + v * uv[j + 2] + w * uv[j + 4]) / sum : 0.5;

			// 5 cm: kerbs are over the road, paint and bricks only over one another
			if (isDrawn(id, across) && (!found || height >= found.height - 0.05)) {
				found = {id, height: Math.max(height, found?.height ?? height)};
			}
		}
	}

	return found;
}

/** The last vertex of the last triangle of a texture over a place, as the buffer of a tile lists them; -1 for none */
export function findVertex(position: ArrayLike<number>, textureId: ArrayLike<number>, id: number, x: number, z: number): number {
	for (let i = textureId.length - 3; i >= 0; i -= 3) {
		if (textureId[i] !== id) {
			continue;
		}

		const corners = [0, 3, 6].map(o => [position[i * 3 + o] - x, position[i * 3 + o + 2] - z]);
		const turns = corners.map(([ax, az], c) => ax * corners[(c + 1) % 3][1] - az * corners[(c + 1) % 3][0]);

		if (turns.some(t => t !== 0) && (turns.every(t => t >= 0) || turns.every(t => t <= 0))) {
			return i + 2;
		}
	}

	return -1;
}
