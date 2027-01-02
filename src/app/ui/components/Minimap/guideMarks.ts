// What a game has on the maps besides the ground (`lib/game/mapGuide.ts`): a picture for each kind of place, the way to go, home.
// The pictures are drawn here with a few lines each, 24 units wide, so nothing is loaded for them
import type {MapView} from "../../../../../partmoor/mapview/mapview.js";
import {Facility, FacilityKind, MapGuide} from "~/lib/game/mapGuide";
import {toTile} from "./mapTiles";

interface Sign {
	color: string;
	/** Filled, in a square of 24 */
	shape: string;
}

export type SignName = FacilityKind | 'home' | 'car' | 'target';

export const Signs: Record<SignName, Sign> = {
	// a shop under its awning
	convenience: {color: '#2f8f4e', shape: 'M4 4h16l2 6a2.6 2.6 0 0 1-4 1.6 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-4 0A2.6 2.6 0 0 1 2 10zM4 13.6h16V21h-5v-5h-4v5H4z'},
	// a cart
	supermarket: {color: '#1f6fb2', shape: 'M2 3h3.4l.9 3H22l-2.6 8.4H8.4l.5 1.8h10.6v2H7.4L4 5H2zM9.4 19.4a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zm8 0a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z'},
	// a pump
	fuel: {color: '#b4690e', shape: 'M4 3h10v18H4zM6 5.4v5h6v-5zM15 11h2.4v6.2a1 1 0 0 0 2 0V9.4L16.4 6.4l1.4-1.4 3.6 3.6v8.8a3 3 0 0 1-6 0V13H15z'},
	// a cross, and one in a house
	pharmacy: {color: '#0f8f84', shape: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'},
	hospital: {color: '#c62f3b', shape: 'M5 3h4.2v7h5.6V3H19v18h-4.2v-7H9.2v7H5z'},
	// a shield
	police: {color: '#3c48a8', shape: 'M12 2l9 3.4v6c0 5.2-3.6 8.8-9 10.8-5.4-2-9-5.6-9-10.8v-6zM12 7.2l-1.4 3H7.4l2.5 2.2-.8 3.3 2.9-1.8 2.9 1.8-.8-3.3 2.5-2.2h-3.2z'},
	home: {color: '#8a5a12', shape: 'M12 3l10 8.6h-2.8V21h-5.4v-6h-3.6v6H4.8v-9.4H2z'},
	car: {color: '#c2410c', shape: 'M6.4 5h11.2l2 5.4A2.6 2.6 0 0 1 22 13v5h-2.4v2.2h-3V18H7.4v2.2h-3V18H2v-5a2.6 2.6 0 0 1 2.4-2.6zM8 7.2L6.8 10.4h10.4L16 7.2zM6 12.8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm12 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z'},
	target: {color: '#e0362c', shape: 'M12 1.6a7.6 7.6 0 0 1 7.6 7.6c0 5.4-7.6 13.2-7.6 13.2S4.4 14.6 4.4 9.2A7.6 7.6 0 0 1 12 1.6zm0 4.6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'}
};

const paths: Map<SignName, Path2D> = new Map();

const getPath = (name: SignName): Path2D => {
	if (!paths.has(name)) {
		paths.set(name, new Path2D(Signs[name].shape));
	}

	return paths.get(name);
};

/** A round badge with its picture, `radius` pixels. What is of no use any more is grey, with a stroke through it */
export function drawSign(context: CanvasRenderingContext2D, x: number, y: number, name: SignName, radius: number, isBad: boolean = false): void {
	context.save();
	context.translate(x, y);
	context.fillStyle = isBad ? '#5d5f63' : Signs[name].color;
	context.strokeStyle = '#fff';
	context.lineWidth = Math.max(1.5, radius / 8);
	context.beginPath();
	context.arc(0, 0, radius, 0, Math.PI * 2);
	context.fill();
	context.stroke();

	const size = radius * 1.24 / 24;

	context.save();
	context.scale(size, size);
	context.translate(-12, -12);
	context.fillStyle = isBad ? '#c9cbcf' : '#fff';
	context.fill(getPath(name), 'evenodd');
	context.restore();

	if (isBad) {
		context.strokeStyle = '#ff6a5c';
		context.lineWidth = radius / 4;
		context.beginPath();
		context.moveTo(-radius * 0.68, radius * 0.68);
		context.lineTo(radius * 0.68, -radius * 0.68);
		context.stroke();
	}

	context.restore();
}

/** The way that is left, in the units of the tiles. A dark edge, so that it is seen on light roads as well */
export function drawWay(context: CanvasRenderingContext2D, {way, target}: MapGuide, width: number): void {
	if (!way || way.length < 2) {
		return;
	}

	context.lineCap = context.lineJoin = 'round';

	for (const [color, times] of [['#3a2400', 1.7], ['#ffb02a', 1]] as const) {
		context.strokeStyle = color;
		context.lineWidth = width * times;
		context.setLineDash([]);
		context.beginPath();
		way.forEach(([x, z]) => {
			const at = toTile({x, z});

			context.lineTo(at.x, at.y);
		});
		context.stroke();
	}

	if (target) {
		// from the road to the door
		const [end, to] = [toTile({x: way[way.length - 1][0], z: way[way.length - 1][1]}), toTile(target)];

		context.setLineDash([width * 0.2, width * 1.8]);
		context.beginPath();
		context.moveTo(end.x, end.y);
		context.lineTo(to.x, to.y);
		context.stroke();
		context.setLineDash([]);
	}
}

/** A word beside a mark, readable over anything */
export function drawNote(context: CanvasRenderingContext2D, x: number, y: number, text: string): void {
	context.font = '700 13px system-ui, sans-serif';
	context.textAlign = 'left';
	context.textBaseline = 'middle';

	const width = context.measureText(text).width;

	context.fillStyle = 'rgba(20, 20, 22, 0.86)';
	context.fillRect(x, y - 10, width + 10, 20);
	context.fillStyle = '#ffb9b0';
	context.fillText(text, x + 5, y + 1);
}

/** Pixels: two places of one kind nearer to each other than this are one on the map, until one looks closer */
const Crowded = 26;
const Radius = 12;
const Finger = 30;

/** Those that have room on the map as it is now; the one that is led to always has */
function thin(guide: MapGuide, place: (one: {x: number; z: number}) => [number, number], width: number, height: number): {facility: Facility; at: [number, number]}[] {
	const shown: {facility: Facility; at: [number, number]}[] = [];

	for (const facility of guide.picked ? [guide.picked, ...guide.facilities] : guide.facilities) {
		const at = place(facility);

		if (at[0] > -Radius && at[1] > -Radius && at[0] < width + Radius && at[1] < height + Radius &&
			!shown.some(one => Math.hypot(one.at[0] - at[0], one.at[1] - at[1]) < (one.facility.kind === facility.kind ? Crowded : Crowded * 0.6))) {
			shown.push({facility, at});
		}
	}

	return shown;
}

const onView = (view: MapView) => (one: {x: number; z: number}): [number, number] => {
	const {x, y} = toTile(one);

	return view.place(x, y);
};

/** On the big map: the places, home, the cars and where one is led */
export function drawGuide(context: CanvasRenderingContext2D, guide: MapGuide, view: MapView, spot: (one: {x: number; z: number}) => [number, number]): void {
	for (const {facility, at: [x, y]} of thin(guide, spot, view.width, view.height)) {
		const note = guide.noteOf(facility);

		drawSign(context, x, y, facility.kind, Radius, note !== null);

		if (note) {
			drawNote(context, x + Radius + 3, y, note);
		}
	}

	guide.cars.forEach(car => drawSign(context, ...spot(car), 'car', Radius));

	if (guide.home) {
		drawSign(context, ...spot(guide.home), 'home', Radius + 2);
	}

	if (guide.target) {
		const [x, y] = spot(guide.target);

		drawSign(context, x, y - Radius * 2, 'target', Radius + 2);
	}
}

/** So many places at the most on the small map, and how big they are */
const MostNear = 16;
const NearRadius = 13;

/**
 * On the small round map: the nearest places that are on it, home and the car, and on its rim where one is led
 * @param offset pixels from the middle of the map
 */
export function drawGuideNear(
	context: CanvasRenderingContext2D, guide: MapGuide, offset: (one: {x: number; z: number}) => [number, number], middle: number, rim: number
): void {
	const near = guide.facilities.map(facility => ({facility, at: offset(facility)})).filter(({at}) => Math.hypot(...at) <= rim)
		.sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at));
	const shown: typeof near = [];

	for (const one of near) {
		if (shown.length < MostNear && !shown.some(({at}) => Math.hypot(at[0] - one.at[0], at[1] - one.at[1]) < NearRadius * 1.6)) {
			shown.push(one);
		}
	}

	shown.reverse().forEach(({facility, at: [dx, dy]}) => drawSign(context, middle + dx, middle + dy, facility.kind, NearRadius, guide.noteOf(facility) !== null));

	for (const [spots, name] of [[guide.cars, 'car'], [guide.home ? [guide.home] : [], 'home']] as const) {
		for (const spot of spots) {
			const [dx, dy] = offset(spot);

			if (Math.hypot(dx, dy) <= rim) {
				drawSign(context, middle + dx, middle + dy, name, NearRadius);
			}
		}
	}

	if (guide.target) {
		const [dx, dy] = offset(guide.target);
		const share = Math.min(1, rim / Math.hypot(dx, dy));

		// too far for this map: on its rim, that way
		drawSign(context, middle + dx * share, middle + dy * share, 'target', NearRadius + 3);
	}
}

/** The place under a finger */
export function findTapped(guide: MapGuide, view: MapView, px: number, py: number): Facility | null {
	const away = ({at: [x, y]}: {at: [number, number]}): number => Math.hypot(x - px, y - py);
	const [near] = thin(guide, onView(view), view.width, view.height).sort((a, b) => away(a) - away(b));

	return near && away(near) < Finger ? near.facility : null;
}
