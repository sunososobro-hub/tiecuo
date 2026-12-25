/** The small square where new features live first (docs/test-area.md) */
export const TrialArea = {south: 24.91235, north: 24.91505, west: 121.14421, east: 121.14719};

export function inTrialArea({lat, lon}: {lat: number; lon: number}): boolean {
	return lat >= TrialArea.south && lat <= TrialArea.north && lon >= TrialArea.west && lon <= TrialArea.east;
}

/** Half of the neighbours are careful. It goes with their looks, so one person stays the same person */
export const isCareful = (look: number): boolean => look % 2 === 1;

/** For a point of a zoom 16 tile, in meters from its south-west corner: x grows to the north, z to the east */
export function isTilePointInTrialArea(tileX: number, tileY: number, x: number, z: number, size: number): boolean {
	const tiles = 2 ** 16;
	const lon = (tileX + z / size) / tiles * 360 - 180;
	const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (tileY + 1 - x / size) / tiles))) * 180 / Math.PI;

	return inTrialArea({lat, lon});
}

/** The line that hurries the player on the first day, from seconds of play until dark; null once it is dark */
export function countdownText(secondsLeft: number): string | null {
	if (secondsLeft <= 0) {
		return null;
	}

	const seconds = Math.ceil(secondsLeft);

	return `天黑前囤貨　還有 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
