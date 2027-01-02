import type {Stairs} from "../../../lib/game/hiding";
import type {House} from "./housePlan";

/** So far before the first step and behind the last one one stands, metres */
const Clear = 0.4;

/** The way up from the ground floor of a house (#812), in the house's own coordinates */
export default function groundStairs({flights: [flight], storeys, unit}: House): Stairs | undefined {
	if (!flight || !storeys[1]) {
		return undefined;
	}

	const {x, z, upX, upZ, run} = flight;
	const at = (along: number): {x: number; z: number} => ({x: x + upX * along, z: z + upZ * along});

	return {foot: at(-Clear * unit), head: at(run + Clear * unit), floor: storeys[1].floorHeight};
}
