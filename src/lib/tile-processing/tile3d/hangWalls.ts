/**
 * The walls of mapmoor's `getQuayWalls` and `createSeaWalls` count the V of their sides from the foot. Water runs down from the upper edge, and
 * a wall may change its height along the way, so here V is 0 up there and goes down from it (#1334). Changes the buffer itself.
 * Each side is two triangles: two corners below (1, 2), the one above the first (3), then 2, the one above it, and 3 again. What lies flat stays
 */
export default function hangWalls<T extends {normalBuffer: Float32Array; uvBuffer: Float32Array}>(walls: T): T {
	const {normalBuffer: normal, uvBuffer: uv} = walls;

	for (let i = 0; i + 5 < normal.length / 3; i += 6) {
		if (normal[i * 3 + 1] > 0.99) {
			continue;
		}

		const [left, right] = [uv[(i + 2) * 2 + 1], uv[(i + 4) * 2 + 1]];

		for (const [corner, top] of [[0, left], [1, right], [2, left], [3, right], [4, right], [5, left]]) {
			uv[(i + corner) * 2 + 1] -= top;
		}
	}

	return walls;
}
