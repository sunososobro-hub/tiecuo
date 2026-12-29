import Coast, {Edge, QuayTop} from "~/lib/earthworks/coast";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import Tile3DHuggingGeometry from "~/lib/tile-processing/tile3d/features/Tile3DHuggingGeometry";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

// The wall of a quay (#780): straight down from its edge into the water, with a low curb on top, as on every quay a car
// could roll off. It stands on the ground as fences do, so its heights count from the top of the quay. Meters

const CurbHeight = 0.2;
const CurbWidth = 0.5;
/** Below the quay: under the water, also at low tide */
const Depth = QuayTop + 0.8;
/** One picture of concrete is so wide */
const PictureSize = 4;

/** A road runs so near: the curb is painted in yellow and black, so that nobody drives off (#905) */
const StripeReach = 12;
/** Added to the V of the top of such a curb. Whole pictures, so the concrete looks the same; materials.ts paints it */
export const StripeMark = 64;

type Point = [number, number];

/** @param size of the tile: what lies in the next one is built there */
export default function getQuayWalls(coast: Coast, size: number, scale: number, roads: Point[][] = []): Tile3DHuggingGeometry | null {
	const position: number[] = [];
	const normal: number[] = [];
	const uv: number[] = [];
	const boundingBox = new AABB3D();

	const addQuad = (a: Point, b: Point, heightA: number, c: Point, d: Point, heightB: number, [nx, ny, nz]: number[], along: number, height: number, mark: number = 0): void => {
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]) / scale;
		const corners: [Point, number, number, number][] = [
			[a, heightA, 0, 0], [b, heightA, length, 0], [c, heightB, 0, height],
			[b, heightA, length, 0], [d, heightB, length, height], [c, heightB, 0, height]
		];

		for (const [[x, z], y, u, v] of corners) {
			position.push(x, y * scale, z);
			normal.push(nx, ny, nz);
			uv.push((along + u) / PictureSize, v / PictureSize + mark);
			boundingBox.includePoint(new Vec3(x, y * scale, z));
		}
	};

	let along = 0;

	for (const edge of coast.getQuayEdges()) {
		const piece = clipToTile(edge, size);

		if (!piece) {
			continue;
		}

		let [a, b] = piece;
		const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
		// Out to the water when it lies to the left of the way from a to b
		const toWater = (): Point => [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
		const [middleX, middleZ] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		const [outX, outZ] = toWater();

		if (!coast.isWater(middleX + outX * 0.1 * scale, middleZ + outZ * 0.1 * scale)) {
			[a, b] = [b, a];
		}

		const [nx, nz] = toWater();
		const inside = ([x, z]: Point): Point => [x - nx * CurbWidth * scale, z - nz * CurbWidth * scale];
		const [innerA, innerB] = [inside(a), inside(b)];

		addQuad(a, b, -Depth, a, b, CurbHeight, [nx, 0, nz], along, Depth + CurbHeight);
		const [atX, atZ] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
		const mark = roads.some(road => road.some((p, i) => i > 0 && getGap(atX, atZ, road[i - 1], p) < StripeReach * scale)) ?
			StripeMark : 0;

		addQuad(a, b, CurbHeight, innerA, innerB, CurbHeight, [0, 1, 0], along, CurbWidth, mark);
		addQuad(innerB, innerA, 0, innerB, innerA, CurbHeight, [-nx, 0, -nz], along, CurbHeight);
		along = (along + length / scale) % PictureSize;
	}

	return position.length === 0 ? null : {
		type: 'hugging',
		boundingBox,
		positionBuffer: new Float32Array(position),
		normalBuffer: new Float32Array(normal),
		uvBuffer: new Float32Array(uv),
		textureIdBuffer: new Uint8Array(position.length / 3).fill(ProjectedTextures.Concrete)
	};
}

function getGap(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

export function clipToTile({a, b}: Edge, size: number): [Point, Point] | null {
	let [from, to] = [0, 1];

	for (const k of [0, 1]) {
		const d = b[k] - a[k];

		if (d === 0) {
			// On the very edge between two tiles it is built by the one in the south or west
			if (a[k] < 0 || a[k] >= size) {
				return null;
			}

			continue;
		}

		const [p, q] = [-a[k] / d, (size - a[k]) / d];

		from = Math.max(from, Math.min(p, q));
		to = Math.min(to, Math.max(p, q));
	}

	const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

	return to - from > 1e-6 ? [at(from), at(to)] : null;
}
