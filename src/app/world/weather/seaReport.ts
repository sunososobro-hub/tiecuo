// The wind and the waves of the sea one is at, as they are now (#1293): partmoor's `weather` asks our /api/weather (docs/weather.md).
// Until there is an answer, and where there is none, it is the sea of config.json. Nothing is asked for inland: call `look` near a sea only
import '../../../../partmoor/sea/weather.js';
import {createOnline} from '../../../../partmoor/net/online.js';
import {isInTaiwan} from "~/lib/game/landing";
import MathUtils from "~/lib/math/MathUtils";

export interface SeaReport {
	/** Where one is, Mercator meters. As often as one likes: the same square of 0.1 degrees is asked for once an hour */
	look(x: number, z: number): void;
	/**
	 * Once in every frame, seconds. The numbers go to new ones within a minute
	 * @param isSeen whether there are waves to be seen: if not, they may as well be the new ones at once
	 */
	update(deltaTime: number, isSeen: boolean): PartmoorSeaState;
}

/** @param sea of config.json. How high it may get (`most`) is not for the report to say */
export function createSeaReport({most, ...sea}: PartmoorSeaState): SeaReport {
	// Its own, not that of the lists of names: when the share of the weather is used up for the day, the lists still have theirs
	const report = Partmoor.createWeather({kind: 'sea', fallback: sea, online: createOnline({slot: 'tiecuo-weather-online'})});

	return {
		look(x: number, z: number): void {
			const {lat, lon} = MathUtils.meters2degrees(x, z);

			// The server refuses other places (the coast below Mount Fuji), and after that nothing is asked for some minutes, here neither
			if (isInTaiwan(lat, lon)) {
				void report.look(lat, lon);
			}
		},

		update: (deltaTime: number, isSeen: boolean): PartmoorSeaState => isSeen ? report.step(deltaTime) : report.jump()
	};
}
