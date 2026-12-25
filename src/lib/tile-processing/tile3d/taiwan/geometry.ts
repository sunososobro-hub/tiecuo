/** Does the segment touch the box [-halfWidth, halfWidth] x [minZ, maxZ]? */
export function segmentTouchesBox(
	ax: number, az: number, bx: number, bz: number,
	halfWidth: number, minZ: number, maxZ: number
): boolean {
	let start = 0;
	let end = 1;

	for (const [a, d, min, max] of [[ax, bx - ax, -halfWidth, halfWidth], [az, bz - az, minZ, maxZ]]) {
		if (Math.abs(d) < 1e-9) {
			if (a < min || a > max) {
				return false;
			}

			continue;
		}

		const t0 = (min - a) / d;
		const t1 = (max - a) / d;
		start = Math.max(start, Math.min(t0, t1));
		end = Math.min(end, Math.max(t0, t1));
	}

	return start <= end;
}

export function isInsidePolygon(x: number, z: number, polygon: [number, number][]): boolean {
	let inside = false;

	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const [xi, zi] = polygon[i];
		const [xj, zj] = polygon[j];

		if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) {
			inside = !inside;
		}
	}

	return inside;
}
