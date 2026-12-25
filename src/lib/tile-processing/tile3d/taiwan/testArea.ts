/** New features only show here until the owner says so, see docs/test-area.md */
export const TestArea = {south: 24.91235, north: 24.91505, west: 121.14421, east: 121.14719};

export const isInTestArea = (lat: number, lon: number): boolean =>
	lat >= TestArea.south && lat <= TestArea.north && lon >= TestArea.west && lon <= TestArea.east;
