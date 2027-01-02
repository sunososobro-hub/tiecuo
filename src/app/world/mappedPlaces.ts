import config from "~/resources/config.json";
import type {MappedPlaces} from "~/lib/tile-processing/tile3d/mappedTemples";

/**
 * `mappedCrossings`, `mappedTemples` and `mappedParks` of config.json, each with `mapped` and the `rules` that differ from mapmoor's
 * (its `docs/geometry.md` and `docs/temples-and-parks.md`). `?crossings=0`, `?temples=0` and `?parks=0` in the address show the old picture
 */
export default function getMappedPlaces(search: string): MappedPlaces {
	const asked = new URLSearchParams(search);
	const pick = <T>(name: string, {mapped, rules}: {mapped: boolean; rules: object}): T | null =>
		(asked.get(name) === null ? mapped : asked.get(name) !== '0') ? <T>rules : null;

	return {
		crossings: pick('crossings', config.mappedCrossings),
		temples: pick('temples', config.mappedTemples),
		parks: pick('parks', config.mappedParks)
	};
}
