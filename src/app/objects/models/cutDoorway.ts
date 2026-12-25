import {GLBGeometry} from "./parseGLB";

/** x, y, z, normal, color: nine numbers of one corner */
type Corner = number[];

function clip(polygon: Corner[], side: (c: Corner) => number): Corner[] {
	return polygon.flatMap((a, i) => {
		const b = polygon[(i + 1) % polygon.length];
		const [sa, sb] = [side(a), side(b)];
		const result = sa >= 0 ? [a] : [];

		if (sa * sb < 0) {
			result.push(a.map((v, k) => v + (b[k] - v) * sa / (sa - sb)));
		}

		return result;
	});
}

/** Cuts a doorway through a part that stands along x: everything between left and right, up to top, is gone */
export default function cutDoorway(part: GLBGeometry, left: number, right: number, top: number): GLBGeometry {
	const position: number[] = [], normal: number[] = [], color: number[] = [], tint: number[] = [], indices: number[] = [];

	for (let i = 0; i < part.indices.length; i += 3) {
		const triangle = [0, 1, 2].map(k => {
			const at = part.indices[i + k] * 3;

			return [part.position, part.normal, part.color].flatMap(list => Array.from(list.subarray(at, at + 3)));
		});
		const middle = clip(clip(triangle, c => c[0] - left), c => right - c[0]);

		for (const piece of [clip(triangle, c => left - c[0]), clip(triangle, c => c[0] - right), clip(middle, c => c[1] - top)]) {
			const first = tint.length;

			// A piece that only touches the edge has no surface
			if (piece.length < 3) {
				continue;
			}

			for (const corner of piece) {
				position.push(...corner.slice(0, 3));
				normal.push(...corner.slice(3, 6));
				color.push(...corner.slice(6, 9));
				tint.push(part.tint[part.indices[i]]);
			}

			for (let k = 2; k < piece.length; k++) {
				indices.push(first, first + k - 1, first + k);
			}
		}
	}

	return {
		...part,
		position: new Float32Array(position),
		normal: new Float32Array(normal),
		color: new Float32Array(color),
		tint: new Uint8Array(tint),
		uv: new Float32Array(tint.length * 2),
		indices: new Uint32Array(indices)
	};
}
