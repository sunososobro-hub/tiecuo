import type {StreamBedRules} from "../../../mapmoor/earthworks";
import config from "~/resources/config.json";

/**
 * How streams are set into a hill (#1508): `streamBeds` of config.json, what is left out as in mapmoor's `docs/ground.md`.
 * `?beds=0` in the address: water lies on the slope, to compare
 */
export default function getStreamBedRules(search: string): Partial<StreamBedRules> | null {
	return new URLSearchParams(search).get('beds') === '0' ? null : <Partial<StreamBedRules>>config.streamBeds;
}
