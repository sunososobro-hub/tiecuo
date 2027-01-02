import {IslandBox, toIsland} from "~/lib/scenery/island";
import {TrainConfig} from "~/lib/scenery/train";
import {SceneryStart} from "~/lib/scenery/start";
import type {QuickPlace} from "~/lib/game/quickPlaces";
import MathUtils from "~/lib/math/MathUtils";

// What is written on a picture (#1405): the name of the place it was taken at, from what the game has itself

/** Meters around each: 綠島 is four kilometers long and its start lies in the south */
const GreenIsland = {name: '綠島', lat: SceneryStart.lat + 0.01, lon: SceneryStart.lon + 0.016, reach: 4500};
const StationReach = 1500;
const PlaceReach = 1500;

const distance = (a: {lat: number; lon: number}, b: {lat: number; lon: number}): number =>
	Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111320;

/** '' where nothing the game knows is near */
export function getPlaceName(at: {lat: number; lon: number}, isOnTrain: boolean, hasIsland: boolean, places: QuickPlace[]): string {
	const {x, y} = MathUtils.degrees2meters(at.lat, at.lon);
	const own = toIsland(x, y);

	if (hasIsland && own.x > IslandBox.x0 && own.x < IslandBox.x1 && own.z > IslandBox.z0 && own.z < IslandBox.z1) {
		return '雲蓮島';
	}

	if (distance(at, GreenIsland) < GreenIsland.reach) {
		return GreenIsland.name;
	}

	if (isOnTrain) {
		const [station] = Object.values(TrainConfig.starts).sort((a, b) => distance(at, a) - distance(at, b));

		if (station && distance(at, station) < StationReach) {
			return station.name;
		}
	}

	const [near] = places.filter(place => distance(at, place) < PlaceReach).sort((a, b) => distance(at, a) - distance(at, b));

	return near?.name ?? '';
}
