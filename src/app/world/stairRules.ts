import type {StairRules} from "../../../mapmoor/roads";
import {isOn} from "~/app/world/bridgeRules";
import config from "~/resources/config.json";

/** Of the outdoor stairs (mapmoor#174), or null without them: `stairs.on` of config.json, `?stairs=0` in the address. What it leaves out is as mapmoor has it */
export default function getStairRules(search: string): Partial<StairRules> | null {
	const {on, ...rules} = config.stairs;

	return isOn(search, 'stairs', on) ? rules : null;
}
