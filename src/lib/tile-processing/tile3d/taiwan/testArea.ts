import MathUtils from "~/lib/math/MathUtils";

// docs/test-area.md: new features show here first
export const TestArea = {south: 24.91235, north: 24.91505, west: 121.14421, east: 121.14719};

/** x (north) and z (east) are Mercator meters */
export default function isInTestArea(x: number, z: number): boolean {
	const {lat, lon} = MathUtils.meters2degrees(x, z);

	return lat >= TestArea.south && lat <= TestArea.north && lon >= TestArea.west && lon <= TestArea.east;
}
