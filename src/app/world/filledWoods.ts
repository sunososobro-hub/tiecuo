import config from "~/resources/config.json";

/**
 * Whether trees also stand where OpenStreetMap says nothing and ESA WorldCover has trees (mapmoor#121, `docs/woods.md` there):
 * `woods.filled` of config.json, `?filledwoods=0` in the address
 */
export default function hasFilledWoods(search: string): boolean {
	const asked = new URLSearchParams(search).get('filledwoods');

	return asked === null ? config.woods.filled : asked !== '0';
}

/**
 * Whether the trees of a wood go by what kind of wood it is (mapmoor#141, `docs/forest-types.md` there) and not by the height alone:
 * `woods.types` of config.json, `?foresttypes=0` in the address
 */
export function hasForestTypes(search: string): boolean {
	const asked = new URLSearchParams(search).get('foresttypes');

	return asked === null ? config.woods.types : asked !== '0';
}
