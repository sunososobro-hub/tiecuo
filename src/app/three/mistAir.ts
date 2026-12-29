/** The thin-air amount for the separate distance-only preset. It follows the
 * existing outdoor weather and leaves the first 100 m clear. No new shader. */
export const DistanceMist = '4';
const DistanceAir = 0.25;

export type AirUniforms = {air: {value: number}; mist: {value: number}; beams: {value: number}};

/** Called after MapLight resets the weather each frame. Preserve the explicitly
 * fog-free mode (#694 / #704) and the existing gameplay fog levels. Fog-free also
 * takes the light in the air: with a low sun it brightens the distance like haze (#757). */
export function applyMistAir(sky: AirUniforms, value: string, levelHaze: number | null, share: number): void {
	if (Number(value) === 0) {
		sky.air.value = 0;
		sky.mist.value = 0;
		sky.beams.value = 0;
	} else if (value === DistanceMist) {
		sky.air.value *= DistanceAir;
		sky.mist.value = 0;
	} else if (levelHaze !== null) {
		sky.air.value = (1 - share) * sky.air.value + share * Math.max(sky.air.value, levelHaze);
	}
}
