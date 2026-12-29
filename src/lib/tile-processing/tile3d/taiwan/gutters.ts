/** Grated drain covers along both edges of a street with houses, and a manhole now and then. All sizes are in meters */

type Point = [number, number];

export interface GutterRoad {
	points: Point[];
	halfWidth: number;
	/** Null for paths that get no drains: footways, railways */
	roadClass: string;
	id: number;
}

export const GutterWidth = 0.45;
export const ManholeSize = 0.8;
export const ManholeGap: [number, number] = [20, 40];
const Step = 2;

function getSegmentDistance(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
	const [dx, dz] = [bx - ax, bz - az];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));

	return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** Lines along the middle of each strip of covers. A strip breaks where it would cross another road, and where `isWanted` says no */
export function getGutters(roads: GutterRoad[], isWanted: (x: number, z: number) => boolean): Point[][] {
	const streets = roads.filter(road => road.roadClass !== null);
	const boxes = streets.map(({points, halfWidth}) => [
		Math.min(...points.map(p => p[0])) - halfWidth, Math.min(...points.map(p => p[1])) - halfWidth,
		Math.max(...points.map(p => p[0])) + halfWidth, Math.max(...points.map(p => p[1])) + halfWidth
	]);
	const gutters: Point[][] = [];

	for (const road of streets) {
		const offset = road.halfWidth - GutterWidth / 2;
		const isOnOtherRoad = (x: number, z: number): boolean => streets.some((other, i) => {
			const [minX, minZ, maxX, maxZ] = boxes[i];

			return other !== road && x >= minX && x <= maxX && z >= minZ && z <= maxZ &&
				// The same street cut in two goes on in a straight line: its edge is exactly as far as this strip
				other.points.slice(1).some((b, j) => getSegmentDistance(x, z, other.points[j], b) < other.halfWidth - GutterWidth);
		});

		for (const side of [1, -1]) {
			let line: Point[] = [];
			const end = (): void => {
				if (line.length > 1) {
					gutters.push(line);
				}

				line = [];
			};

			for (let i = 0; i < road.points.length - 1; i++) {
				const [ax, az] = road.points[i];
				const [bx, bz] = road.points[i + 1];
				const length = Math.hypot(bx - ax, bz - az);

				if (length === 0) {
					continue;
				}

				const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
				const steps = Math.max(1, Math.ceil(length / Step));

				// Each segment is its own strip: a shared corner point would cut across a bend
				end();

				for (let j = 0; j <= steps; j++) {
					const position = length * j / steps;
					const x = ax + dx * position - dz * side * offset;
					const z = az + dz * position + dx * side * offset;

					if (isWanted(x, z) && !isOnOtherRoad(x, z)) {
						line.push([x, z]);
					} else {
						end();
					}
				}
			}

			end();
		}
	}

	// Only the two ends of a straight strip are needed
	return gutters.map(line => [line[0], line[line.length - 1]]);
}

/** Manholes, each as a short line along its road, 20-40 m apart in the right-hand lane */
export function getManholes(roads: GutterRoad[], isWanted: (x: number, z: number) => boolean): [Point, Point][] {
	const manholes: [Point, Point][] = [];

	for (const road of roads) {
		if (road.roadClass === null) {
			continue;
		}

		let state = Math.abs(Math.floor(road.id + road.points[0][0] * 7 + road.points[0][1] * 13)) % 233280;
		const random = (): number => (state = (state * 9301 + 49297) % 233280) / 233280;
		const getGap = (): number => ManholeGap[0] + random() * (ManholeGap[1] - ManholeGap[0]);
		let position = getGap() / 2;

		for (let i = 0; i < road.points.length - 1; i++) {
			const [ax, az] = road.points[i];
			const [bx, bz] = road.points[i + 1];
			const length = Math.hypot(bx - ax, bz - az);

			for (; position < length; position += getGap()) {
				const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
				const x = ax + dx * position - dz * road.halfWidth * 0.4;
				const z = az + dz * position + dx * road.halfWidth * 0.4;

				if (isWanted(x, z)) {
					const half = ManholeSize / 2;

					manholes.push([[x - dx * half, z - dz * half], [x + dx * half, z + dz * half]]);
				}
			}

			position -= length;
		}
	}

	return manholes;
}
