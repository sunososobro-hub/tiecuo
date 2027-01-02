/** The ground one landmark takes (#1459), in map units. Where they are: outlines.ts */
export interface Site {
	x: number;
	z: number;
	/** From its middle to its farthest corner */
	reach: number;
	/** Around what it covers, with room for a body: [x, z] of one corner after the other */
	rings: number[][][];
}

export function isOnSite({x: atX, z: atZ, reach, rings}: Site, x: number, z: number): boolean {
	if (Math.abs(x - atX) > reach || Math.abs(z - atZ) > reach) {
		return false;
	}

	let isInside = false;

	// a ring inside another turns it around: a yard one can walk into
	for (const ring of rings) {
		for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
			const [[ax, az], [bx, bz]] = [ring[i], ring[j]];

			if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) {
				isInside = !isInside;
			}
		}
	}

	return isInside;
}
