import config from "~/resources/config.json";

/**
 * Whether trees also stand where OpenStreetMap says nothing and ESA WorldCover has trees (mapmoor#121, `docs/woods.md` there):
 * `woods.filled` of config.json, `?filledwoods=0` in the address
 */
export default function hasFilledWoods(search: string): boolean {
	const asked = new URLSearchParams(search).get('filledwoods');

	return asked === null ? config.woods.filled : asked !== '0';
}
