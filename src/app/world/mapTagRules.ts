import type {MapTagRules} from "~/lib/tile-processing/tile3d/mapTags";
import config from "~/resources/config.json";

/** The newer tags of the map (`tile3d/mapTags.ts`). `?maptags=0` in the address: as before they were read, to compare */
export default function getMapTagRules(search: string): MapTagRules | null {
	return new URLSearchParams(search).get('maptags') === '0' ? null : config.mapTags;
}
