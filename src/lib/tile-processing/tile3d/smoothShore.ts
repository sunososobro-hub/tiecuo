import {Point} from "~/lib/tile-processing/tile3d/shores";

// Banks without saw teeth (#1085): the corners of an outline as it is mapped are rounded off

/** So far along both sides of a corner the round part begins, at most. Meters. The bank covers what is cut off */
const Round = 7;
/** Of a side between two corners, so that two round parts never cross */
const Share = 0.45;
/** Points on the round part, without its ends */
const Steps = 3;

/**
 * @param points a ring (closed) or a line, whose ends stay
 * @param keeps a corner that has to stay where it is
 */
export default function roundCorners(
	points: Point[], isRing: boolean, mercatorScale: number, keeps: (corner: Point) => boolean = (): boolean => false
): Point[] {
	// A ring of the map may say its first point twice
	const last = points.length - 1;
	const list = isRing && last > 0 && points[0][0] === points[last][0] && points[0][1] === points[last][1] ? points.slice(0, last) : points;
	const count = list.length;

	if (count < 3) {
		return points;
	}

	return list.flatMap((corner, i): Point[] => {
		if (!isRing && (i === 0 || i === count - 1) || keeps(corner)) {
			return [corner];
		}

		const towards = (other: Point): Point => {
			const length = Math.hypot(other[0] - corner[0], other[1] - corner[1]);
			const t = length > 0 ? Math.min(Round * mercatorScale / length, Share) : 0;

			return [corner[0] + (other[0] - corner[0]) * t, corner[1] + (other[1] - corner[1]) * t];
		};
		const from = towards(list[(i + count - 1) % count]);
		const to = towards(list[(i + 1) % count]);

		return Array.from({length: Steps + 2}, (_, k): Point => {
			const t = k / (Steps + 1);
			const at = (axis: 0 | 1): number => (1 - t) * (1 - t) * from[axis] + 2 * (1 - t) * t * corner[axis] + t * t * to[axis];

			return [at(0), at(1)];
		});
	});
}
