import {Area, readTowns, Topology, whereIs} from "~/lib/game/taiwanMap";

/** The borders of the towns: fetched when a map is first looked at, 100 KB nobody else needs */
let areas: Promise<Area[]> = null;

/** 「桃園市復興區」, '' at sea and where the borders cannot be had */
export default async function getTownName(lat: number, lon: number): Promise<string> {
	areas ??= fetch('./guess/taiwanTowns.json').then(async response => {
		if (!response.ok) {
			throw new Error(`taiwanTowns.json: ${response.status}`);
		}

		return readTowns(await response.json() as Topology);
	});

	try {
		return whereIs(await areas, lat, lon);
	} catch (e) {
		console.warn('The town cannot be named', e);
		areas = null;

		return '';
	}
}
