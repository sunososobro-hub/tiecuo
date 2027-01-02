/** Which of these places (x, y, z) are nearer than that, and which are not: their numbers */
export function groupByDistance(places: number[][], x: number, y: number, z: number, within: number): {near: number[]; far: number[]} {
	const found: {near: number[]; far: number[]} = {near: [], far: []};

	places.forEach(([px, py, pz], i) => found[Math.hypot(px - x, py - y, pz - z) < within ? 'near' : 'far'].push(i));
	return found;
}
