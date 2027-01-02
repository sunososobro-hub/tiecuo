// The garden walls of the map (#950). They are only drawn, laid over the ground: nobody is stopped by them, and the camera
// behind the person did not know of them either. This keeps where they stand, for the camera alone. Meters
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

/** An upright piece of wall, seen from above a line */
export interface SightWall {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	bottom: number;
	top: number;
}

/** What nobody can see through: not wire, not railings */
const Opaque: ReadonlySet<number> = new Set([
	ProjectedTextures.StoneWall, ProjectedTextures.ConcreteWall, ProjectedTextures.Hedge, ProjectedTextures.WoodFence, ProjectedTextures.ConcreteFence,
	ProjectedTextures.SeaWall
]);
/** ax, az, bx, bz, height above the ground */
const Size = 5;
/** Lower than this nothing is hidden */
const LeastHeight = 0.5;
/** The walls around are gathered again after this many meters, or seconds as tiles come and go */
const KeepMeters = 1;
const KeepMs = 500;

/** From the vertices of `TileHuggingMesh`: mapmoor begins each piece with its two feet and what is above the first */
export function readGardenWalls({positionBuffer: p, textureIdBuffer: ids}: {positionBuffer: Float32Array; textureIdBuffer: Uint8Array}): Float32Array {
	const walls: number[] = [];

	for (let vertex = 0; vertex + 2 < ids.length; vertex += 3) {
		const at = vertex * 3;

		if (Opaque.has(ids[vertex]) && p[at] === p[at + 6] && p[at + 2] === p[at + 8] && p[at + 1] === p[at + 4] &&
			p[at + 7] - p[at + 1] > LeastHeight) {
			walls.push(p[at], p[at + 2], p[at + 3], p[at + 5], p[at + 7]);
		}
	}

	return new Float32Array(walls);
}

interface WallTile {
	position: {x: number; z: number};
	huggingMesh?: {walls: Float32Array};
}

export default class GardenWalls {
	private near: SightWall[] = [];
	private at: {x: number; z: number; time: number} = null;

	public constructor(private readonly getTiles: () => Iterable<WallTile>, private readonly tileSize: number) {
	}

	/** Those up to `reach` from here along each axis */
	public getNear(x: number, z: number, reach: number, getGround: (x: number, z: number) => number | null, now: number = performance.now()): SightWall[] {
		if (!this.at || Math.hypot(x - this.at.x, z - this.at.z) > KeepMeters || now - this.at.time > KeepMs) {
			this.at = {x, z, time: now};
			this.near = this.gather(x, z, reach + KeepMeters, getGround);
		}

		return this.near;
	}

	private gather(x: number, z: number, reach: number, getGround: (x: number, z: number) => number | null): SightWall[] {
		const near: SightWall[] = [];

		for (const {position, huggingMesh} of this.getTiles()) {
			const localX = x - position.x;
			const localZ = z - position.z;

			if (!huggingMesh || Math.min(localX, localZ) < -reach || Math.max(localX, localZ) > this.tileSize + reach) {
				continue;
			}

			const {walls} = huggingMesh;

			for (let i = 0; i < walls.length; i += Size) {
				const ax = walls[i] - localX, az = walls[i + 1] - localZ, bx = walls[i + 2] - localX, bz = walls[i + 3] - localZ;

				if (ax > reach && bx > reach || ax < -reach && bx < -reach || az > reach && bz > reach || az < -reach && bz < -reach) {
					continue;
				}

				const ground = getGround(x + (ax + bx) / 2, z + (az + bz) / 2);

				if (ground !== null) {
					near.push({ax: ax + x, az: az + z, bx: bx + x, bz: bz + z, bottom: ground, top: ground + walls[i + 4]});
				}
			}
		}

		return near;
	}
}

/** The walls that this line, seen from above, crosses: how high they go, and how far along the line */
export function getCrossed(walls: SightWall[], from: {x: number; z: number}, to: {x: number; z: number}): {top: number; far: number}[] {
	const side = (px: number, pz: number, qx: number, qz: number, x: number, z: number): number => (qx - px) * (z - pz) - (qz - pz) * (x - px);

	return walls.flatMap(({ax, az, bx, bz, top}) => {
		const here = side(ax, az, bx, bz, from.x, from.z);
		const there = side(ax, az, bx, bz, to.x, to.z);
		const isMet = here * there < 0 && side(from.x, from.z, to.x, to.z, ax, az) * side(from.x, from.z, to.x, to.z, bx, bz) <= 0;

		return isMet ? [{top, far: here / (here - there) * Math.hypot(to.x - from.x, to.z - from.z)}] : [];
	});
}

/** How thick a wall is for the eye */
const Half = 0.08;

function getDistance({ax, az, bx, bz}: SightWall, x: number, z: number): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** Tells whether a point is in one of the walls that cross the line, seen from above. Only good for points over that line */
export function createSolid(
	walls: SightWall[], from: {x: number; z: number}, to: {x: number; z: number}
): (x: number, y: number, z: number) => boolean {
	const crossed = walls.filter(wall => getCrossed([wall], from, to).length > 0);

	return (x, y, z) => crossed.some(wall => y > wall.bottom && y < wall.top && getDistance(wall, x, z) < Half);
}
