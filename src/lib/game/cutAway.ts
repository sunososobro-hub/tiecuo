// Takes the inside of a box out of a heap of triangles, so that a shop can stand in the ground floor of a building (#243)

/** A corner: x, y, z first, then whatever else goes along with it (picture coordinates, normal, color) */
export type Corner = number[];
/** Not negative on the inside of the box */
export type Side = (corner: Corner) => number;

const mix = (a: Corner, b: Corner, t: number): Corner => a.map((v, i) => v + (b[i] - v) * t);

/** The part of a convex polygon where `side` is not negative */
export function clip(polygon: Corner[], side: Side): Corner[] {
	const result: Corner[] = [];

	polygon.forEach((a, i) => {
		const b = polygon[(i + 1) % polygon.length];
		const [sa, sb] = [side(a), side(b)];

		if (sa >= 0) {
			result.push(a);
		}

		if (sa * sb < 0) {
			result.push(mix(a, b, sa / (sa - sb)));
		}
	});

	return result;
}

export const fan = (polygon: Corner[]): Corner[] => (
	polygon.slice(2).flatMap((corner, i) => [polygon[0], polygon[i + 1], corner])
);

/** What is left of the triangles (three corners each) outside the box; those that do not touch it stay as they are */
export default function cutAway(corners: Corner[], box: Side[]): Corner[] {
	const result: Corner[] = [];

	for (let i = 0; i + 3 <= corners.length; i += 3) {
		const triangle = corners.slice(i, i + 3);

		if (box.some(side => triangle.every(corner => side(corner) <= 0))) {
			result.push(...triangle);
			continue;
		}

		let rest = triangle;

		for (const side of box) {
			result.push(...fan(clip(rest, corner => -side(corner))));
			rest = clip(rest, side);
		}
	}

	return result;
}
