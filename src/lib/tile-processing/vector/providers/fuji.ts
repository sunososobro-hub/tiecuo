// The small part of Japan around Mount Fuji that is on the map besides Taiwan (#668), as tools/map/japan.json of mapmoor cuts it

const [West, South, East, North] = [138.6, 35.3, 138.92, 35.58];

export const FujiBounds = {west: West, south: South, east: East, north: North};
export const FujiSummit = {lat: 35.3606, lon: 138.7274};

export function isInFuji(lat: number, lon: number): boolean {
	return lat >= South && lat <= North && lon >= West && lon <= East;
}

/** Whether a map tile touches that part: the file for it has those tiles whole, and Taiwan's has nothing there */
export function isFujiTile(x: number, y: number, zoom: number): boolean {
	const size = 2 ** zoom;
	const lon = (column: number): number => column / size * 360 - 180;
	const lat = (row: number): number => Math.atan(Math.sinh(Math.PI * (1 - 2 * row / size))) * 180 / Math.PI;

	return lon(x + 1) > West && lon(x) < East && lat(y) > South && lat(y + 1) < North;
}
