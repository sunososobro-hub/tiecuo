import {isOn} from "~/app/world/bridgeRules";
import type {RiverRules} from "~/lib/tile-processing/tile3d/rivers";
import config from "~/resources/config.json";

/**
 * How rivers and wide water lie on flat land (mapmoor#214), or null where they are as high as the land: `rivers.on` of config.json,
 * `?riverlevel=0` in the address. What it leaves out is as mapmoor has it (`getRiverDefaults`)
 */
export default function getRiverRules(search: string): RiverRules | null {
	const {on, ...rules} = config.rivers;

	return isOn(search, 'riverlevel', on) ? rules : null;
}
