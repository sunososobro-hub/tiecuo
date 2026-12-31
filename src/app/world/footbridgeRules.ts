import type {FootbridgeRules} from "~/lib/tile-processing/tile3d/bridges";
import config from "~/resources/config.json";

/** Of the bridges for people (#1160), or null without them: `bridges.foot.on` of config.json, `?footbridges=0` in the address */
export default function getFootbridgeRules(search: string): FootbridgeRules & {pierEvery: number; postEvery: number} | null {
	const {foot} = config.bridges;
	const asked = new URLSearchParams(search).get('footbridges');

	return (asked === null ? foot.on : asked !== '0') ? foot : null;
}
