/** The distance-only preset. It follows the existing outdoor weather and leaves the first 100 m clear. No new shader. */
export const DistanceMist = '4';
/**
 * A quarter of the weather's air (#718) took 4% from a hill 2 km away and could not be seen (#1207). Now ridges one behind the other are
 * paler step by step, and beyond `DistanceReach` meters it gets hardly any thicker, so Mount Fuji is still there
 */
const DistanceAir = 1.8;
const DistanceReach = 2500;

/** `reach`: partmoor's `outdoor` from 0.46 on, with `layered` */
export type AirUniforms = {air: {value: number}; mist: {value: number}; beams: {value: number}; reach?: {value: number}};

/** Called after MapLight resets the weather each frame. Preserve the explicitly
 * fog-free mode (#694 / #704) and the existing gameplay fog levels. Fog-free also
 * takes the light in the air: with a low sun it brightens the distance like haze (#757). */
export function applyMistAir(sky: AirUniforms, value: string, levelHaze: number | null, share: number): void {
	if (sky.reach) {
		sky.reach.value = value === DistanceMist ? DistanceReach : 0;
	}

	if (Number(value) === 0) {
		sky.air.value = 0;
		sky.mist.value = 0;
		sky.beams.value = 0;
	} else if (value === DistanceMist) {
		// a release of partmoor without it: thin as before, or what is far away would be gone
		sky.air.value *= sky.reach ? DistanceAir : 0.25;
		sky.mist.value = 0;
	} else if (levelHaze !== null) {
		sky.air.value = (1 - share) * sky.air.value + share * Math.max(sky.air.value, levelHaze);
	}
}
