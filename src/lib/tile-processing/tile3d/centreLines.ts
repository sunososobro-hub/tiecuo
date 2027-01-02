// Where a double yellow line is painted (#1442), for who wants to know who crosses it. It is read off the very triangles the road is drawn
// with, and by the same numbers as the picture (`readLanes` and `getRoad` in three/materials.ts): no line there, none here.
// 自己寫 centreLines：線畫在哪是這款的著色器決定的；有沒有跨過去是 partmoor `course`
import type Tile3DProjectedGeometry from "./features/Tile3DProjectedGeometry";
import {ZIndexMap} from "./features/Tile3DProjectedGeometry";
import {MaterialNumbers} from "./materialNumbers";

/** As in the U of a road, see mapmoor's `getRoadUV` */
const Seed = 81;
const Plain = 8;

/** Whether this U is that of a road with a double yellow line, and the U it lies at; null without one */
export function getYellowU(u: number): number | null {
	const code = Math.floor(u / 3);
	const lanes = (code % Seed + Seed) % Seed;
	const look = Math.floor(code / Seed);
	// streets without a line in the middle add 8 to their seed, motorways have -1, or -2 without it
	const isDivided = look > -1.5 && look < Plain - 0.5;

	return isDivided && lanes % 9 > 0 && Math.floor(lanes / 9) > 0 ? code * 3 + 1.5 : null;
}

const isMarked = (id: number): boolean => id === MaterialNumbers.asphalt_road || id === MaterialNumbers.concrete_road;

/** What lies over a road and has no such line: the asphalt of a junction, another road. Paint and covers of drains lie on it */
const isOver = (zIndex: number, own: number): boolean => zIndex > own && zIndex < ZIndexMap.Rail;

const Cell = 16;
/** A line is looked at every so many map units: where it is covered it ends */
const Step = 0.5;
/** Pieces shorter than this say nothing, map units */
const Least = 0.05;

type Triangle = [number, number, number, number, number, number];

/** What lies over the roads, by squares of the ground */
class Covers {
	private readonly cells: Map<number, {zIndex: number; triangle: Triangle}[]> = new Map();

	public add(zIndex: number, triangle: Triangle): void {
		const [ax, az, bx, bz, cx, cz] = triangle;

		for (let i = Math.floor(Math.min(ax, bx, cx) / Cell); i <= Math.floor(Math.max(ax, bx, cx) / Cell); i++) {
			for (let j = Math.floor(Math.min(az, bz, cz) / Cell); j <= Math.floor(Math.max(az, bz, cz) / Cell); j++) {
				const key = i * 4096 + j;

				if (!this.cells.has(key)) {
					this.cells.set(key, []);
				}

				this.cells.get(key).push({zIndex, triangle});
			}
		}
	}

	public has(x: number, z: number, own: number): boolean {
		return (this.cells.get(Math.floor(x / Cell) * 4096 + Math.floor(z / Cell)) ?? []).some(({zIndex, triangle: [ax, az, bx, bz, cx, cz]}) => {
			if (!isOver(zIndex, own)) {
				return false;
			}

			const a = (bx - ax) * (z - az) - (bz - az) * (x - ax);
			const b = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
			const c = (ax - cx) * (z - cz) - (az - cz) * (x - cx);

			return a >= 0 && b >= 0 && c >= 0 || a <= 0 && b <= 0 && c <= 0;
		});
	}
}

const getLevel = (zIndex: number): boolean => zIndex >= ZIndexMap.AsphaltDriveway && zIndex < ZIndexMap.Rail;

/** @returns ax, az, bx, bz of every straight piece of line of a tile, in its coordinates; null without any */
export default function getCentreLines(
	projected: readonly Pick<Tile3DProjectedGeometry, 'zIndex' | 'positionBuffer' | 'uvBuffer' | 'textureIdBuffer'>[]
): Float32Array | null {
	const found: {zIndex: number; line: [number, number, number, number]}[] = [];

	for (const {zIndex, positionBuffer: at, uvBuffer: uv, textureIdBuffer: ids} of projected) {
		if (!getLevel(zIndex)) {
			continue;
		}

		for (let i = 0; i < ids.length; i += 3) {
			const yellow = isMarked(ids[i]) ? getYellowU(uv[i * 2]) : null;

			if (yellow === null) {
				continue;
			}

			const ends: [number, number][] = [];

			// the line goes through a triangle where its U does
			for (let k = 0; k < 3; k++) {
				const [a, b] = [i + k, i + (k + 1) % 3];
				const [u, v] = [uv[a * 2] - yellow, uv[b * 2] - yellow];

				if (u < 0 !== v < 0) {
					const t = u / (u - v);

					ends.push([at[a * 3] + (at[b * 3] - at[a * 3]) * t, at[a * 3 + 2] + (at[b * 3 + 2] - at[a * 3 + 2]) * t]);
				}
			}

			if (ends.length === 2 && Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]) > Least) {
				found.push({zIndex, line: [...ends[0], ...ends[1]]});
			}
		}
	}

	if (found.length === 0) {
		return null;
	}

	const covers = new Covers();

	for (const {zIndex, positionBuffer: at, textureIdBuffer: ids} of projected) {
		if (!getLevel(zIndex)) {
			continue;
		}

		for (let i = 0; i < ids.length; i += 3) {
			const [a, b, c] = [i * 3, i * 3 + 3, i * 3 + 6];

			covers.add(zIndex, [at[a], at[a + 2], at[b], at[b + 2], at[c], at[c + 2]]);
		}
	}

	const lines: number[] = [];

	for (const {zIndex, line: [ax, az, bx, bz]} of found) {
		const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / Step));
		let from: number = null;

		for (let i = 0; i <= steps; i++) {
			const t = (i + 0.5) / steps;
			const isSeen = i < steps && !covers.has(ax + (bx - ax) * t, az + (bz - az) * t, zIndex);

			if (isSeen) {
				from ??= i / steps;
			} else if (from !== null) {
				const to = i / steps;

				lines.push(ax + (bx - ax) * from, az + (bz - az) * from, ax + (bx - ax) * to, az + (bz - az) * to);
				from = null;
			}
		}
	}

	return lines.length > 0 ? new Float32Array(lines) : null;
}

/** The same on the deck of a bridge, which has its U from its right edge to its left one */
export function getDeckCentreLine(
	{ax, az, bx, bz, half, paint}: {ax: number; az: number; bx: number; bz: number; half: number; paint?: {minU: number; maxU: number; material: number} | null}
): [number, number, number, number] | null {
	const yellow = paint && isMarked(paint.material) ? getYellowU(paint.minU) : null;
	const long = Math.hypot(bx - ax, bz - az);

	if (yellow === null || long === 0) {
		return null;
	}

	// right of somebody heading h is (-cos h, sin h)
	const right = half * (1 - 2 * (yellow - paint.minU) / (paint.maxU - paint.minU));
	const [x, z] = [-(bz - az) / long * right, (bx - ax) / long * right];

	return [ax + x, az + z, bx + x, bz + z];
}
