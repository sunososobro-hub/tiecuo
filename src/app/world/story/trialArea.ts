/** The small square where new features live first (docs/test-area.md) */
export const TrialArea = {south: 24.91235, north: 24.91505, west: 121.14421, east: 121.14719};

export function inTrialArea({lat, lon}: {lat: number; lon: number}): boolean {
	return lat >= TrialArea.south && lat <= TrialArea.north && lon >= TrialArea.west && lon <= TrialArea.east;
}

/** Half of the neighbours are careful. It goes with their looks, so one person stays the same person */
export const isCareful = (look: number): boolean => look % 2 === 1;
