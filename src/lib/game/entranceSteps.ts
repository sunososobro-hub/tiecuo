// The stairs of the MRT entrance (civic/metro_entrance.glb) as something walked on, not into (#537): the steps up from
// the pavement, the landing, and the flight down behind it. Sizes in meters of the model, x to the side, z to the street.
// Another model in its place (config.json) needs these measured again

/** Half the width between the two side walls */
const Half = 1.75;
const Back = -2.45;
const Front = 2.47;
/** The landing: nothing of the steps is higher than this */
const Top = 0.76;

const Flights = 10;
const FlightFrom = -2.3;
const FlightTo = 1;

export interface Step {
	back: number;
	front: number;
	/** Of its tread, above the origin of the model */
	height: number;
}

export const EntranceHalf = Half;

export const EntranceSteps: readonly Step[] = [
	{back: 2.22, front: 2.46, height: 0.26},
	{back: 1.98, front: 2.22, height: 0.43},
	{back: 1.74, front: 1.98, height: 0.59},
	{back: FlightTo, front: 1.74, height: 0.75},
	...Array.from({length: Flights}, (_, i): Step => {
		const length = (FlightTo - FlightFrom) / Flights;

		return {back: FlightFrom + i * length, front: FlightFrom + (i + 1) * length, height: 0.13 + i * 0.062};
	})
];

/** Whether a triangle of the model, its corners as x, y, z, is all part of the steps: not a wall */
export function isStepTriangle(corners: ArrayLike<number>[]): boolean {
	return corners.every(({0: x, 1: y, 2: z}) => Math.abs(x) <= Half + 0.01 && y <= Top && z >= Back && z <= Front);
}
