import type {Site} from "~/app/world/landmarks/site";
import {getLandmarkKey} from "~/app/world/landmarks/taipei101";
import {Landmarks} from "~/app/world/landmarks/list";
import {hasLineLandmarks, LineLandmarks} from "~/lib/scenery/landmarks";
import MathUtils from "~/lib/math/MathUtils";

// What of the ground every landmark takes (#1459): known before its model has come, so that nobody lands where its walls are going to
// stand. Made by tools/landmark-outlines.mjs out of the models themselves; outlines.test.ts fails when a model is changed without it.
// Bridges have none: one walks over and under them

/** Around what each covers, with room for a body: [north, east] in meters from its middle, one corner after the other */
export const Outlines: Record<string, number[][][]> = require('./outlines.json');

export const getName = (file: string): string => file.match(/([\w-]+)\.glb/)[1];

export function createSite(name: string, lat: number, lon: number): Site {
	const {x, y: z} = MathUtils.degrees2meters(lat, lon);
	const scale = MathUtils.getMercatorScaleFactor(lat);
	const rings = Outlines[name].map(ring => ring.map(([north, east]) => [x + north * scale, z + east * scale]));

	return {x, z, rings, reach: Math.max(...rings.flat().map(corner => Math.hypot(corner[0] - x, corner[1] - z)))};
}

/** Of all landmarks that are drawn: without the key the map keeps its own buildings there */
export function getSites(search: string): Site[] {
	return [
		...(getLandmarkKey() ? Landmarks.map(({files, center}) => createSite(getName(files.near), center.lat, center.lon)) : []),
		...(hasLineLandmarks(search) ? LineLandmarks.filter(({name}) => Outlines[name]).map(({name, lat, lon}) => createSite(name, lat, lon)) : [])
	];
}
