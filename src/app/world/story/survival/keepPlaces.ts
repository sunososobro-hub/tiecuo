import readPlaces from "../../../../lib/game/ownPlaces";
import {distanceAndBearing} from "../../../../lib/game/survival";

/** Metres: shops are asked for this far around the player, and again after going so far from there. As SurvivalDash does */
const Radius = 1500;
const Again = 500;
/** Seconds until it is tried again when there was no answer */
const RetryAfter = 15;

/**
 * Has the shops around the player for `getPlaces` to answer with. The panel that asks for them in the other games is put
 * away in the first version (#380), and the survival story (#1148) lives by them
 */
export default function createPlaceKeeper(): (lat: number, lon: number, seconds: number) => void {
	let asked: {lat: number; lon: number} = null;
	let wait = 0;

	return (lat, lon, seconds) => {
		wait -= seconds;

		if (wait > 0 || asked && distanceAndBearing(asked.lat, asked.lon, lat, lon).distance < Again) {
			return;
		}

		asked = {lat, lon};
		wait = 1;
		readPlaces(lat, lon, Radius).catch(e => {
			console.warn('No shops around here', e);
			asked = null;
			wait = RetryAfter;
		});
	};
}
