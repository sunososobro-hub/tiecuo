import type {VillageRoadRules} from "~/lib/tile-processing/tile3d/villageRoads";
import config from "~/resources/config.json";

/** How roads through villages look (mapmoor#162): `villageRoads` of config.json. `?villages=0` in the address: as those of a town, to compare */
export default function getVillageRoadRules(search: string): VillageRoadRules | null {
	return new URLSearchParams(search).get('villages') === '0' ? null : <VillageRoadRules>config.villageRoads;
}
