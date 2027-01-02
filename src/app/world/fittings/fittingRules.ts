import config from "~/resources/config.json";
import type {FittingRules} from "~/lib/tile-processing/tile3d/fittings";

export interface FittingSettings extends FittingRules {
	/** Meters to the last one that is drawn, and to the last of what has thin bars and fins (`isFine`); on a phone so much of that */
	far: number;
	fine: number;
	phone: number;
}

/**
 * What hangs on the plain blocks of the map (#1330), or null for nothing: `fittings` of config.json.
 * `?fittings=0` in the address leaves them plain, `?fittings=all` takes all of Taiwan
 */
export default function getFittingRules(
	search: string, {on, ...rules}: FittingSettings & {on: boolean} = config.fittings
): FittingSettings | null {
	const asked = new URLSearchParams(search).get('fittings');

	if (asked === '0' || !on && asked !== 'all') {
		return null;
	}

	return asked === 'all' ? {...rules, where: null} : rules;
}
