import {getWantedLines, KerbWidth} from "~/lib/tile-processing/tile3d/taiwan/kerbs";
import {Point} from "~/lib/tile-processing/tile3d/taiwan/roadNetwork";

/**
 * Red lines along the kerb (#508): the map does not say where stopping is forbidden, so it is guessed: where the ground
 * behind the kerb is paved, unlike the asphalt before it. All sizes are in meters
 */

export const RedLineWidth = 0.12;
/** From the edge of the road to the middle of the line */
const Inset = 0.2;
/** This far behind the kerb the ground is looked at */
const Behind = KerbWidth + 0.25;

/** @param kerbs lines with the road on their left, as `getKerbMesh` takes them */
export default function getRedLines(kerbs: Point[][], isPaved: (x: number, z: number) => boolean): Point[][] {
	const getNormal = ([ax, az]: Point, [bx, bz]: Point): Point => {
		const length = Math.hypot(bx - ax, bz - az) || 1;

		return [(bz - az) / length, -(bx - ax) / length];
	};
	const lines: Point[][] = [];

	for (const kerb of kerbs) {
		// Segment by segment: what lies behind depends on which way the kerb runs there
		const pieces = getWantedLines([kerb], ([x, z]) => {
			const [a, b] = getSegment(kerb, x, z);
			const [nx, nz] = getNormal(a, b);

			return isPaved(x + nx * Behind, z + nz * Behind);
		});

		for (const piece of pieces) {
			const normals = piece.slice(1).map((b, i) => getNormal(piece[i], b));

			lines.push(piece.map(([x, z], i): Point => {
				const before = normals[i - 1] ?? normals[0];
				const after = normals[i] ?? normals[normals.length - 1];
				const [nx, nz] = [before[0] + after[0], before[1] + after[1]];
				const scale = 2 / Math.max(1, nx * nx + nz * nz);

				return [x - nx * scale * Inset, z - nz * scale * Inset];
			}));
		}
	}

	return lines;
}

/** The segment of the line on which the point lies */
function getSegment(line: Point[], x: number, z: number): [Point, Point] {
	let best: [Point, Point] = [line[0], line[1]];
	let nearest = Infinity;

	for (let i = 1; i < line.length; i++) {
		const [[ax, az], [bx, bz]] = [line[i - 1], line[i]];
		const [dx, dz] = [bx - ax, bz - az];
		const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
		const distance = Math.hypot(ax + dx * t - x, az + dz * t - z);

		if (distance < nearest) {
			[nearest, best] = [distance, [line[i - 1], line[i]]];
		}
	}

	return best;
}
