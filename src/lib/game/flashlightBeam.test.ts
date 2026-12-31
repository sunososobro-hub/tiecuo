import {getFlashlightBeam} from "~/lib/game/flashlightBeam";

it('leaves the beam in the air as it was', () => {
	expect(getFlashlightBeam(25, false)).toEqual({power: 25, ahead: 0.5});
});

it('under water gives no surface in view more than a fifth of what one a meter away gets in the air', () => {
	const beam = getFlashlightBeam(25, true);

	expect(beam.ahead).toBeLessThan(0);
	// the light falls off as 1 / distance, and a surface in view is at least as far as the start is behind the eyes
	expect(beam.power / -beam.ahead).toBeLessThanOrEqual(25 / 5);
});
