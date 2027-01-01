// The waves under one who swims (#1293). Whether one is in the sea, afloat or under is worked out against its still surface,
// as before: a wave only carries the eyes up and down with it, and is taken off again wherever that is asked

/** Meters of the waves over the still sea at a place of the map; null where nothing draws any */
type WaveHeight = (x: number, z: number) => number;

let getWave: WaveHeight = null;
let lift = 0;

export function setSeaWaves(wave: WaveHeight | null): void {
	getWave = wave;
}

/**
 * Meters to lift the eyes by, kept for `isUnderSea`.
 * @param eye above the still surface; null for who is not in the water @param depth of the still water
 */
export function liftSwimmer(x: number, z: number, eye: number | null, depth: number): number {
	// who stands on the bottom is carried less, and under water everything is as it was without waves
	lift = eye === null || eye < 0 || !getWave ? 0 : getWave(x, z) * Math.max(0, Math.min(1, depth));

	return lift;
}

/** Meters, as it was last set */
export const getSeaLift = (): number => lift;

/** Adding a wave and taking it off again is not exact */
const Exact = 1e-6;

/** Whether eyes at this height of the map are under water, whatever wave they are on */
export const isUnderSea = (y: number): boolean => y - lift < -Exact;
