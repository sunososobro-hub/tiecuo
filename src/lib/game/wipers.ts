// The windshield wipers of the car one sits in (#569): where they are in their stroke. The one stroke is there and back

/** Less rain than this leaves them parked */
const Drizzle = 0.05;
/** Seconds of one stroke in the lightest and in the heaviest rain */
const Slowest = 1.6;
const Fastest = 0.9;

/** Strokes counted so far; a whole number is parked. `rain` 0..1, seconds. A stroke begun is finished after the rain stops */
export function turnWipers(phase: number, rain: number, deltaTime: number): number {
	const isWet = rain > Drizzle;

	if (!isWet && Number.isInteger(phase)) {
		return phase;
	}

	const next = phase + deltaTime / (Slowest + (Fastest - Slowest) * Math.min(rain, 1));

	return isWet ? next : Math.min(next, Math.ceil(phase));
}

/** How far up the stroke they are, 0 parked .. 1 at the top */
export function getWiperReach(phase: number): number {
	return (1 - Math.cos(2 * Math.PI * phase)) / 2;
}
