import * as config from "../../resources/config.json";

// Where the scenery mode begins and under what sky (#1236): `scenery.start` and `scenery.sky` of src/resources/config.json

const {start, sky} = (config as unknown as {scenery: {
	start: {lat: number; lon: number; yaw: number; /** Degrees down the camera behind the person looks on arriving */ pitch: number};
	/** The moment the clock stands at, and the clouds: 0 clear, 1 overcast */
	sky: {time: string; clouds: number};
};}).scenery;

export const SceneryStart = start;
export const ScenerySky = {time: Date.parse(sky.time), clouds: sky.clouds};

const Hour = 3600000;
/** Taiwan is so many hours ahead */
const Ahead = 8;

/** @param chosen an hour of the same day in Taiwan, or anything else for the one of the config (the setting `sceneryHour`) */
export function getSceneryTime(chosen: string): number {
	const hour = parseFloat(chosen);

	return Number.isNaN(hour) ? ScenerySky.time : Math.floor((ScenerySky.time / Hour + Ahead) / 24) * 24 * Hour + (hour - Ahead) * Hour;
}
