// The ground on top of the walls that hold a hill beside a road (mapmoor#162): the land drawn below it is lower there. Who comes down the hill stands on it

/** `ledges` of mapmoor's `createRoadWalls`: x, height, z of the three corners of each triangle */
interface LedgeTile {
	position: {x: number; z: number};
	ledges?: Float32Array;
}

/** Map units along one side */
const CellSize = 16;
const Triangle = 9;
const toKey = (x: number, z: number): number => Math.floor(x / CellSize) * 4096 + Math.floor(z / CellSize);

function sort(ledges: Float32Array): Map<number, number[]> {
	const cells = new Map<number, number[]>();

	for (let at = 0; at < ledges.length; at += Triangle) {
		const xs = [ledges[at], ledges[at + 3], ledges[at + 6]].map(v => Math.floor(v / CellSize));
		const zs = [ledges[at + 2], ledges[at + 5], ledges[at + 8]].map(v => Math.floor(v / CellSize));

		for (let i = Math.min(...xs); i <= Math.max(...xs); i++) {
			for (let j = Math.min(...zs); j <= Math.max(...zs); j++) {
				const key = i * 4096 + j;

				cells.set(key, (cells.get(key) ?? []).concat(at));
			}
		}
	}

	return cells;
}

/** Height of the triangle at the place, null beside it */
function getHeight(ledges: Float32Array, at: number, x: number, z: number): number | null {
	const [ax, ay, az, bx, by, bz, cx, cy, cz] = ledges.subarray(at, at + Triangle);
	const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
	const u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / area;
	const v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / area;

	return u >= -0.001 && v >= -0.001 && u + v <= 1.001 ? ay + (by - ay) * u + (cy - ay) * v : null;
}

/** All heights there are at a place, as `WalkCollision.decks` takes them */
export default function createLedges(getTiles: () => Iterable<LedgeTile>, tileSize: number): (x: number, z: number) => number[] {
	const sorted = new WeakMap<Float32Array, Map<number, number[]>>();

	return (x, z) => {
		const heights: number[] = [];

		for (const {position, ledges} of getTiles()) {
			const [px, pz] = [x - position.x, z - position.z];

			// They reach a little over the edge of their tile
			if (!ledges?.length || px < -CellSize || pz < -CellSize || px > tileSize + CellSize || pz > tileSize + CellSize) {
				continue;
			}

			if (!sorted.has(ledges)) {
				sorted.set(ledges, sort(ledges));
			}

			for (const at of sorted.get(ledges).get(toKey(px, pz)) ?? []) {
				const height = getHeight(ledges, at, px, pz);

				if (height !== null) {
					heights.push(height);
				}
			}
		}

		return heights;
	};
}
