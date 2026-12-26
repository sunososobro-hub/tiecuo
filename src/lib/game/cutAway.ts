// Takes the inside of a box out of a heap of triangles, so that a shop can stand in the ground floor of a building (#243)

/** A corner: x, y, z first, then whatever else goes along with it (picture coordinates, normal, color) */
export type Corner = ArrayLike<number>;
/** A side of the box: a * x + b * y + c * z + d is not negative on the inside */
export type Side = readonly [a: number, b: number, c: number, d: number];

const getDepth = ([a, b, c, d]: Side, corner: Corner): number => a * corner[0] + b * corner[1] + c * corner[2] + d;

function mix(a: Corner, b: Corner, t: number): number[] {
	const corner: number[] = [];

	for (let i = 0; i < a.length; i++) {
		corner.push(a[i] + (b[i] - a[i]) * t);
	}

	return corner;
}

/** The part of a convex polygon on the inner side, or on the outer one */
export function clip(polygon: Corner[], side: Side, isOuter: boolean = false): Corner[] {
	const sign = isOuter ? -1 : 1;
	const depths = polygon.map(corner => sign * getDepth(side, corner));
	const result: Corner[] = [];

	polygon.forEach((a, i) => {
		const next = (i + 1) % polygon.length;
		const [da, db] = [depths[i], depths[next]];

		if (da >= 0) {
			result.push(a);
		}

		if (da * db < 0) {
			result.push(mix(a, polygon[next], da / (da - db)));
		}
	});

	return result;
}

/**
 * What is left of the triangles outside the box; those that do not touch it stay as they are
 * @param corners three after each other for every triangle
 * @param size numbers in a corner
 */
export default function cutAway(corners: Float32Array, size: number, box: Side[]): Float32Array {
	const pieces: Corner[] = [];
	const kept = new Float32Array(corners.length);
	let length = 0;

	for (let i = 0; i < corners.length; i += size * 3) {
		let isOutside = false;
		let isInside = true;

		for (const [a, b, c, d] of box) {
			let deepest = -Infinity;

			for (let k = i; k < i + size * 3; k += size) {
				const depth = a * corners[k] + b * corners[k + 1] + c * corners[k + 2] + d;

				deepest = Math.max(deepest, depth);
				isInside &&= depth >= 0;
			}

			if (deepest <= 0) {
				isOutside = true;
				break;
			}
		}

		if (isOutside) {
			kept.set(corners.subarray(i, i + size * 3), length);
			length += size * 3;
		} else if (!isInside) {
			let rest: Corner[] = [0, 1, 2].map(k => corners.subarray(i + k * size, i + (k + 1) * size));

			for (const side of box) {
				const [first, ...others] = clip(rest, side, true);

				others.slice(1).forEach((corner, k) => pieces.push(first, others[k], corner));
				rest = clip(rest, side);
			}
		}
	}

	const result = new Float32Array(length + pieces.length * size);

	result.set(kept.subarray(0, length));
	pieces.forEach((corner, i) => result.set(corner, length + i * size));

	return result;
}
