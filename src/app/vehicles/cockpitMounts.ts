// Where the driver's eyes are in the insides of the library, and what moves there about what line (#1467). The models say it themselves
// (`extras.sockets` in meshmoor, docs/vehicle-sockets.md there), so another cockpit needs no change here

type Point = [number, number, number];
type Sockets = Record<string, number[][]>;

/** A line something turns about: a point of it, and the way it goes, one long */
export interface Turning {
	at: Point;
	axis: Point;
}

/** Metres in the model: left, up, forward */
export interface CockpitMounts {
	eye: Point;
	/** Of the wheel towards the driver, of a handlebar upwards: a turn to the left is positive */
	steering: Turning;
	/** By the name of their node; about the way out of the windshield, so up from rest is negative */
	wipers: Record<string, Turning>;
	/** Of the car it was made for; nobody asks a motorcycle */
	width: number;
}

function createTurning(at: Point, away: number[]): Turning {
	const size = Math.hypot(...away);

	return {at, axis: away.map(value => value / size) as Point};
}

const Glass = [0, 0.39, 0.92];

/** The inside of a car. These numbers stay for as long as the model has not come, or says nothing. Changed in place, as `CarKinds` is */
export const CarCockpit: CockpitMounts = {
	// far enough back and low enough that the dials and the wheel are in view at the usual 40° (#569)
	eye: [0.36, 1.43, -0.65],
	steering: createTurning([0.36, 1.115, 0.075], [0, 0.4695, -0.8829]),
	wipers: {wiper_l: createTurning([0.431, 1.189, 0.624], Glass), wiper_r: createTurning([-0.194, 1.189, 0.624], Glass)},
	width: 1.85
};

/** The front of the motorcycle and the scooter */
export const BikeCockpit: CockpitMounts = {
	// lower and farther back than a rider's really are, or the hands are under the picture
	eye: [0, 1.32, -0.36],
	steering: createTurning([0, 0.93, 0.5], [0, 1, 0]),
	wipers: {},
	width: 0
};

const isPoint = (point: number[]): boolean => point?.length === 3 && point.every(Number.isFinite);

/** The line through two points, from the second to the first, which is the one to turn around; null where the model gives none */
function readTurning([at, below]: number[][] = []): Turning | null {
	if (!isPoint(at) || !isPoint(below)) {
		return null;
	}

	const away = at.map((value, k) => value - below[k]);

	return Math.hypot(...away) > 0 ? createTurning(at as Point, away) : null;
}

/** What a model says of itself over what was known; what it does not say stays */
export function applyCockpitSockets(mounts: CockpitMounts, sockets: Sockets = {}): void {
	const [eye] = sockets.view_driver ?? [];
	const [min, max] = sockets.vehicle_footprint ?? [];

	if (isPoint(eye)) {
		mounts.eye = eye as Point;
	}

	mounts.steering = readTurning(sockets.steer_axis) ?? mounts.steering;

	for (const name of Object.keys(sockets)) {
		const [, node] = /^(wiper.*)_axis$/.exec(name) ?? [];
		const turning = node && readTurning(sockets[name]);

		if (turning) {
			mounts.wipers[node] = turning;
		}
	}

	if (isPoint(min) && isPoint(max) && max[0] > min[0]) {
		mounts.width = max[0] - min[0];
	}
}
