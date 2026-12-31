// Where the flashlight starts and how strong it is (#584). Its light falls off with the distance from where it starts,
// so what is very close gets very much: under water, where one swims right up to the rocks, that turned them white (#1032)

/** Meters ahead of the person where the beam starts, in the air */
const InFront = 0.5;
/** Under water it starts this far behind the eyes: nothing one looks at is closer to it than this */
export const UnderWaterBehind = 1.5;
/** And this much of its power is left */
export const UnderWaterShare = 0.3;

export function getFlashlightBeam(power: number, isUnderWater: boolean): {power: number; ahead: number} {
	return isUnderWater ?
		{power: power * UnderWaterShare, ahead: -UnderWaterBehind} :
		{power, ahead: InFront};
}
