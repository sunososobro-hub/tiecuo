import {Point} from "~/lib/tile-processing/tile3d/taiwan/roadNetwork";

/** Low walls of concrete along the edge of the road. All sizes are in meters */

export const KerbHeight = 0.15;
export const KerbWidth = 0.15;
/** Heights are taken at the corners only: longer pieces would float over a dip */
const MaxPiece = 5;
const TextureSize = 2;

export interface KerbMesh {
	position: number[];
	uv: number[];
	normal: number[];
}

/** The parts of closed lines for which `isWanted` says yes, asked for every few meters */
export function getWantedLines(rings: Point[][], isWanted: (point: Point) => boolean): Point[][] {
	const lines: Point[][] = [];

	for (const ring of rings) {
		let line: Point[] = [];

		for (let i = 1; i < ring.length; i++) {
			const [[ax, az], [bx, bz]] = [ring[i - 1], ring[i]];
			const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / MaxPiece));

			for (let j = 0; j < steps; j++) {
				const at = (t: number): Point => [ax + (bx - ax) * t / steps, az + (bz - az) * t / steps];

				if (isWanted(at(j + 0.5))) {
					line.push(...(line.length === 0 ? [at(j), at(j + 1)] : [at(j + 1)]));
				} else if (line.length > 0) {
					lines.push(line);
					line = [];
				}
			}
		}

		if (line.length > 0) {
			lines.push(line);
		}
	}

	return lines;
}

/** Along lines that have the road on their left, the kerb on the right of the line; `isInward` puts it on the left */
export function getKerbMesh(lines: Point[][], isInward: boolean = false): KerbMesh {
	const mesh: KerbMesh = {position: [], uv: [], normal: []};
	const width = isInward ? -KerbWidth : KerbWidth;

	for (const line of lines) {
		const isClosed = Math.hypot(line[0][0] - line[line.length - 1][0], line[0][1] - line[line.length - 1][1]) < 0.01;
		const normals = line.slice(1).map(([bx, bz], i): Point => {
			const [ax, az] = line[i];
			const length = Math.hypot(bx - ax, bz - az) || 1;

			return [(bz - az) / length, -(bx - ax) / length];
		});
		const outer = line.map(([x, z], i): Point => {
			const before = normals[i - 1] ?? (isClosed ? normals[normals.length - 1] : normals[0]);
			const after = normals[i] ?? (isClosed ? normals[0] : normals[normals.length - 1]);
			const [nx, nz] = [before[0] + after[0], before[1] + after[1]];
			const scale = 2 / Math.max(1, nx * nx + nz * nz);

			return [x + nx * scale * width, z + nz * scale * width];
		});
		let along = 0;

		for (let i = 0; i < normals.length; i++) {
			const [a, b, c, d] = [line[i], line[i + 1], outer[i + 1], outer[i]];
			const [nx, nz] = normals[i];
			const next = along + Math.hypot(b[0] - a[0], b[1] - a[1]);
			const sign = isInward ? -1 : 1;
			const faces: [Point, Point, number, number, number, number, number][] = [
				[a, b, 0, KerbHeight, -nx * sign, 0, -nz * sign],
				[d, c, 0, KerbHeight, nx * sign, 0, nz * sign]
			];

			for (const [p, q, low, high, x, y, z] of faces) {
				addQuad(mesh, [p[0], low, p[1]], [q[0], low, q[1]], [q[0], high, q[1]], [p[0], high, p[1]], [x, y, z], along, next, KerbHeight);
			}

			addQuad(
				mesh, [a[0], KerbHeight, a[1]], [b[0], KerbHeight, b[1]], [c[0], KerbHeight, c[1]], [d[0], KerbHeight, d[1]],
				[0, 1, 0], along, next, KerbWidth
			);
			along = next;
		}
	}

	return mesh;
}

/** Upright along lines that have the inside on their left */
export function getWallMesh(lines: Point[][], height: number, textureSize: number): KerbMesh {
	const mesh: KerbMesh = {position: [], uv: [], normal: []};

	for (const line of lines) {
		let along = 0;

		for (let i = 1; i < line.length; i++) {
			const [[ax, az], [bx, bz]] = [line[i - 1], line[i]];
			const length = Math.hypot(bx - ax, bz - az);

			if (length > 0) {
				addQuad(
					mesh, [ax, 0, az], [bx, 0, bz], [bx, height, bz], [ax, height, az],
					[(bz - az) / length, 0, -(bx - ax) / length], along, along + length, height, textureSize
				);
			}

			along += length;
		}
	}

	return mesh;
}

function addQuad(
	{position, uv, normal}: KerbMesh, a: number[], b: number[], c: number[], d: number[], n: number[], from: number, to: number, across: number,
	textureSize: number = TextureSize
): void {
	position.push(...a, ...b, ...c, ...a, ...c, ...d);
	uv.push(...[[from, 0], [to, 0], [to, across], [from, 0], [to, across], [from, across]].flat().map(v => v / textureSize));

	for (let i = 0; i < 6; i++) {
		normal.push(...n);
	}
}
