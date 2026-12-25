/** The small square where new features live first (docs/test-area.md) */
export const TestArea = {south: 24.91235, north: 24.91505, west: 121.14421, east: 121.14719};

export function isInTestArea({lat, lon}: {lat: number; lon: number}): boolean {
	return lat >= TestArea.south && lat <= TestArea.north && lon >= TestArea.west && lon <= TestArea.east;
}
