import assetSlots from "~/resources/assetSlots.json";
import ModelLibrary from "../../ModelLibrary";

const {assets} = assetSlots;
/** The name in words.json → the code name in the route list (config.json, `assets`) */
const Videos: Record<string, keyof typeof assets> = {
	airport: 'storyVideoAirport', hospital: 'storyVideoHospital', road: 'storyVideoRoad'
};
const urls: Map<string, Promise<string | null>> = new Map();

/** Fetched from the library the first time somebody looks at it; null when it cannot be had */
export default function getVideo(name: string): Promise<string | null> {
	const path = assets[Videos[name]];

	if (!urls.has(name)) {
		urls.set(name, path ? ModelLibrary.loadRemote(path).then(
			bytes => URL.createObjectURL(new Blob([bytes], {type: 'video/mp4'})),
			() => {
				// asked for again the next time
				urls.delete(name);

				return null;
			}
		) : Promise.resolve(null));
	}

	return urls.get(name);
}
