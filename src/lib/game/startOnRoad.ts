// Where a drive begins (#532): on the road nearest to the chosen place, on its right hand side, along it. Positions are
// map units.

import type {Lane, Placed} from "./traffic";

/** Farther than this the place itself is taken, metres */
const Reach = 150;

/** @param facing heading one would rather go: on a road with both ways the side that goes there is taken */
export function startOnRoad(lanes: readonly Lane[], x: number, z: number, scale: number, facing: number = null): Placed | null {
	let best: Placed = null;
	let bestDistance = Reach * scale;

	for (const {road: {points, half, isBridge, oneway}} of lanes) {
		// what is put on a road begins on the ground
		if (isBridge) {
			continue;
		}

		for (let i = 1; i < points.length; i++) {
			const [ax, az] = points[i - 1];
			const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
			const square = dx * dx + dz * dz;

			if (square === 0) {
				continue;
			}

			const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / square));
			const [px, pz] = [ax + dx * t, az + dz * t];
			const distance = Math.hypot(px - x, pz - z);

			if (distance < bestDistance) {
				const along = Math.atan2(dx, dz);
				const isBack = facing !== null && !oneway && Math.cos(along - facing) < 0;
				const heading = isBack ? Math.atan2(-dx, -dz) : along;

				bestDistance = distance;
				// with x east and z south, the right of somebody heading h is (-cos h, sin h)
				best = {x: px - Math.cos(heading) * half / 2, z: pz + Math.sin(heading) * half / 2, heading};
			}
		}
	}

	return best;
}
