import {isOn} from "~/app/world/bridgeRules";
import type {CanalRules} from "~/lib/tile-processing/tile3d/trenches";
import config from "~/resources/config.json";

/**
 * How the water of canals lies (mapmoor#214), or null where it is as deep below the land everywhere, and leans with it: `canals.on` of
 * config.json, `?canallevel=0` in the address. What it leaves out is as mapmoor has it (`getWaterLevelDefaults`)
 */
export default function getCanalRules(search: string): CanalRules | null {
	const {on, ...rules} = config.canals;

	return isOn(search, 'canallevel', on) ? rules : null;
}
