// Dirt on walls and paved ground (#503): how it is drawn is partmoor `grime`; its colour, size and strengths are
// "materials.wallGrime" and "materials.groundGrime" of config.json (docs/tuning.md). Which wall is dirty is decided by who calls.
import * as TSL from 'three/tsl';
import {float, mix, smoothstep, vec2} from 'three/tsl';
import {groundNoise} from "~/app/three/groundNodes";
import {MaterialScale} from "~/app/three/materialScale";

const kit = (): any => Partmoor.grimeNodes(TSL, {groundNoise});
const colour = ({red, green, blue}: {red: any; green: any; blue: any}): any => [red, green, blue];

/** Multiplies the colour of a wall. place: uv of a wall, x in window widths, y in floors from the foot; strength 0 is clean */
export function wallGrime(place: any, strength: any): any {
	const {size, footHeight, footRagged, foot, streak, stain, footPatchy} = MaterialScale.wallGrime;
	// the mud is not one band of one height (#989): along the wall some stretches are splashed, others hardly
	const splashed = smoothstep(0.3, 0.7, groundNoise(vec2(place.x.mul(1.3).add(19), 7.5)));
	const least = float(1).sub(footPatchy);
	const share = mix(least, 1, splashed);
	// where it is splashed it also reaches higher than usual, or the ground would bury what is left of it
	const reach = mix(least, footPatchy.mul(0.5).add(1), splashed);

	return kit().wallGrime(place, strength, {
		color: colour(MaterialScale.wallGrime), size, footHeight: footHeight.mul(reach), footRagged, foot: foot.mul(share), streak, stain
	});
}

/** Big dark and damp patches on paved ground. Multiplies its colour; at: metres, strength 0 is clean */
export function groundGrime(at: any, strength: any): any {
	const {size, patch, spot} = MaterialScale.groundGrime;

	return kit().groundGrime(at, strength, {color: colour(MaterialScale.groundGrime), size, patch, spot});
}
