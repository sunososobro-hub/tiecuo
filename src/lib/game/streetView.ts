// Where one stands, as text, as Google Street View and as a link back into the game (#577)
import {compassMarks} from "./compass";

export interface Viewpoint {
	lat: number;
	lon: number;
	/** Degrees clockwise from north */
	heading: number;
	/** Degrees, up is positive */
	pitch: number;
	/** Degrees from the left edge of the screen to the right one */
	fov: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);
const turn = (degrees: number): number => (degrees % 360 + 360) % 360;
const at = ({lat, lon}: Viewpoint): string => `${lat.toFixed(5)},${lon.toFixed(5)}`;

export function describeViewpoint(view: Viewpoint): string {
	// the nearest of the eight
	const marks = compassMarks(view.heading);
	const nearest = marks.sort((a, b) => Math.abs(a.at) - Math.abs(b.at))[0];

	return `${at(view).replace(',', ', ')} 臉朝${nearest.label}`;
}

/** https://developers.google.com/maps/documentation/urls (Street View panorama): pitch -90 to 90, fov 10 to 100 */
export function streetViewUrl(view: Viewpoint): string {
	const heading = Math.round(turn(view.heading));
	const pitch = Math.round(clamp(view.pitch, -90, 90));
	const fov = Math.round(clamp(view.fov, 10, 100));

	return 'https://www.google.com/maps/@?api=1&map_action=pano' +
		`&viewpoint=${at(view)}&heading=${heading}&pitch=${pitch}&fov=${fov}`;
}

/** The hash of a link which stands one at the same place facing the same way: lat,lon,pitch,yaw,distance. On foot only the yaw counts */
export function hereHash(view: Viewpoint): string {
	return `#${at(view)},5.00,${turn(view.heading).toFixed(2)},10.00`;
}
