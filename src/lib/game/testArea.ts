// The test area of docs/test-area.md: new features are only active inside it
export const TestArea = {south: 24.91235, north: 24.91505, west: 121.14421, east: 121.14719};

export function isInTestArea(lat: number, lon: number): boolean {
	return lat >= TestArea.south && lat <= TestArea.north && lon >= TestArea.west && lon <= TestArea.east;
}

/** For a point of a zoom 16 tile, in meters from its south-west corner: x grows to the north, z to the east */
export function isTilePointInTestArea(tileX: number, tileY: number, x: number, z: number, size: number): boolean {
	const tiles = 2 ** 16;
	const lon = (tileX + z / size) / tiles * 360 - 180;
	const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (tileY + 1 - x / size) / tiles))) * 180 / Math.PI;

	return isInTestArea(lat, lon);
}
