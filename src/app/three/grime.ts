// Dirt on walls and paved ground (#503): how it is drawn is partmoor `grime`; its colour, size and strengths are
// "materials.wallGrime" and "materials.groundGrime" of config.json (docs/tuning.md). Which wall is dirty is decided by who calls.
import * as TSL from 'three/tsl';
import {groundNoise} from "~/app/three/groundNodes";
import {MaterialScale} from "~/app/three/materialScale";

const kit = (): any => Partmoor.grimeNodes(TSL, {groundNoise});
const colour = ({red, green, blue}: {red: any; green: any; blue: any}): any => [red, green, blue];

/** Multiplies the colour of a wall. place: uv of a wall, x in window widths, y in floors from the foot; strength 0 is clean */
export function wallGrime(place: any, strength: any): any {
	const {size, footHeight, footRagged, foot, streak, stain} = MaterialScale.wallGrime;

	return kit().wallGrime(place, strength, {color: colour(MaterialScale.wallGrime), size, footHeight, footRagged, foot, streak, stain});
}

/** Big dark and damp patches on paved ground. Multiplies its colour; at: metres, strength 0 is clean */
export function groundGrime(at: any, strength: any): any {
	const {size, patch, spot} = MaterialScale.groundGrime;

	return kit().groundGrime(at, strength, {color: colour(MaterialScale.groundGrime), size, patch, spot});
}
