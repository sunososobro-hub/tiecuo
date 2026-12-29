/** Where a ridden scooter stands: its height on the slope and how far the nose is down. Null where the ground is not there yet */
export default function getStance(
	getHeight: (x: number, z: number) => number | null,
	{x, z, heading, pitch = 0}: {x: number; z: number; heading: number; pitch?: number},
	length: number,
	scale: number
): {y: number; pitch: number} | null {
	const reach = length * 0.35 * scale;
	const [front, rear] = [1, -1].map(way => getHeight(x + Math.sin(heading) * reach * way, z + Math.cos(heading) * reach * way));

	return front === null || rear === null ? null : {y: (front + rear) / 2, pitch: pitch - Math.atan2(front - rear, 2 * reach)};
}
