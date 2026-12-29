import {Strip} from "~/lib/earthworks/Earthworks";

/** The middle of a road as the map has it, Mercator meters in a tile */
export interface RoadLine {
	points: [x: number, z: number][];
	halfWidth: number;
}

/** Meters between two heights along a road */
const Spacing = 4;
/** How often each height moves halfway to those beside it: evens out about 35 m to both sides */
const EvenOut = 160;
/** The even height stays this near to the land, meters */
const MaxChange = 5;
/** A road that leans less than the first is left alone, one that leans more than the second is made level. Rise per meter across */
const Leaning = [0.06, 0.12];
/** Behind a quay a road that climbs more than this gets a ramp. Rise per meter */
const RampSlope = 0.08;
/** A ramp to a quay begins so far behind the slope there, along the road */
const RampLength = 35;
/** Roads are followed this far into the next tiles, which do the same, so that both sides come to the same height. The map has 57 m */
export const Beyond = 55;

interface Point {
	x: number;
	z: number;
	natural: number;
	height: number;
	share: number;
	/** Where the map of this tile or the road ends */
	isFixed: boolean;
	beside: {point: Point; near: number}[];
}

const smoothstep = (from: number, to: number, value: number): number => {
	const t = Math.max(0, Math.min(1, (value - from) / (to - from)));

	return t * t * (3 - 2 * t);
};

/** What the shore of the sea does to the land, see `coast` */
interface Quays {
	/** 1 on a quay, down to 0 on the slope behind it */
	getQuay: (x: number, z: number) => number;
}

/**
 * Roads as they are built and not as a cloth on a hill: level from side to side, and even along the way. Where the
 * land is flat nothing changes (share 0). On a quay they lie as it does, and a ramp leads down to it.
 * getNatural: height of the land in Mercator meters
 */
export default function getRoadStrips(
	roads: RoadLine[], tileSize: number, getNatural: (x: number, z: number) => number, quays: Quays = null
): Strip[] {
	// Roads that meet share a point, so they meet at one height
	const points: Map<string, Point> = new Map();
	const lines: {line: Point[]; halfWidth: number}[] = [];

	const getPoint = (x: number, z: number): Point => {
		const key = `${Math.round(x * 20)},${Math.round(z * 20)}`;
		let point = points.get(key);

		if (!point) {
			const natural = getNatural(x, z);
			const inside = Math.min(x, z, tileSize - x, tileSize - z);

			const quay = quays?.getQuay(x, z) ?? 0;

			point = {
				x, z, natural, height: natural, share: 0, isFixed: inside < 0.1 - Beyond || quay === 1, beside: []
			};
			points.set(key, point);
		}

		return point;
	};

	for (const {points: corners, halfWidth} of roads) {
		for (const piece of cutToTile(corners, tileSize)) {
			const line: Point[] = [];

			for (const [x, z] of piece) {
				const point = getPoint(x, z);
				const last = line[line.length - 1];

				if (point === last) {
					continue;
				}

				line.push(point);

				if (last) {
					// One over the distance: a road that climbs evenly is even already, however its points lie
					const near = 1 / Math.max(0.05, Math.hypot(point.x - last.x, point.z - last.z));

					last.beside.push({point, near});
					point.beside.push({point: last, near});
				}
			}

			if (line.length > 1) {
				lines.push({line, halfWidth});
			}
		}
	}

	for (const {line, halfWidth} of lines) {
		line.forEach((point, i) => {
			const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
			const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
			const half = Math.max(3, halfWidth);
			const [acrossX, acrossZ] = [(b.z - a.z) / length * half, (a.x - b.x) / length * half];
			const lean = Math.abs(
				getNatural(point.x + acrossX, point.z + acrossZ) - getNatural(point.x - acrossX, point.z - acrossZ)
			) / (2 * half);

			point.share = Math.max(point.share, smoothstep(Leaning[0], Leaning[1], lean));
		});
	}

	const all = Array.from(points.values());

	if (quays) {
		beginRamps(all.filter(({x, z, natural, isFixed, beside}) => {
			const quay = quays.getQuay(x, z);

			return quay > 0 && quay < 1 && !isFixed && beside.some(({point, near}) => Math.abs(point.natural - natural) * near > RampSlope);
		}));
	}

	const free = all.filter(({isFixed, beside}) => !isFixed && beside.some(({point}) => point !== beside[0].point));

	if (all.every(({share}) => share === 0)) {
		return [];
	}

	evenOut(free, 'height', EvenOut);

	for (const point of free) {
		point.height = Math.max(point.natural - MaxChange, Math.min(point.natural + MaxChange, point.height));
	}

	evenOut(free, 'height', 4);
	evenOut(free, 'share', 6);

	return lines.map(({line, halfWidth}) => ({
		points: line.map(({x, z, height, share}) => ({x, z, height, share: share < 0.02 ? 0 : share})),
		halfWidth
	}));
}

/** The roads that lead away from these places are made as they are built, for some way */
function beginRamps(starts: Point[]): void {
	const reached: Map<Point, number> = new Map(starts.map(point => [point, 0]));

	for (const [point, along] of reached) {
		point.share = 1;

		for (const {point: next, near} of point.beside) {
			const distance = along + 1 / near;

			if (!next.isFixed && distance < RampLength && !reached.has(next)) {
				reached.set(next, distance);
			}
		}
	}
}

function evenOut(points: Point[], key: 'height' | 'share', times: number): void {
	const next = new Float64Array(points.length);

	for (let i = 0; i < times; i++) {
		points.forEach((point, j) => {
			let [sum, weight] = [0, 0];

			for (const {point: other, near} of point.beside) {
				sum += other[key] * near;
				weight += near;
			}

			next[j] = (point[key] + sum / weight) / 2;
		});
		points.forEach((point, j) => {
			point[key] = next[j];
		});
	}
}

/** The pieces of a line inside the tile and a little beyond, with a point every few meters */
function cutToTile(corners: [number, number][], tileSize: number): [number, number][][] {
	const pieces: [number, number][][] = [];
	let piece: [number, number][] = [];

	for (let i = 1; i < corners.length; i++) {
		const [[ax, az], [bx, bz]] = [corners[i - 1], corners[i]];
		const length = Math.hypot(bx - ax, bz - az);

		if (length === 0) {
			continue;
		}

		let [from, to] = [0, 1];

		for (const [a, d] of [[ax, bx - ax], [az, bz - az]]) {
			const [low, high] = [(-Beyond - a) / d, (tileSize + Beyond - a) / d];

			if (d === 0) {
				[from, to] = a < -Beyond || a > tileSize + Beyond ? [1, 0] : [from, to];
			} else {
				from = Math.max(from, Math.min(low, high));
				to = Math.min(to, Math.max(low, high));
			}
		}

		if (from >= to) {
			piece = [];
			continue;
		}

		if (piece.length === 0 || from > 0) {
			piece = [];
			pieces.push(piece);
			piece.push([ax + (bx - ax) * from, az + (bz - az) * from]);
		}

		const count = Math.max(1, Math.ceil((to - from) * length / Spacing));

		for (let k = 1; k <= count; k++) {
			const t = from + (to - from) * k / count;

			piece.push([ax + (bx - ax) * t, az + (bz - az) * t]);
		}
	}

	return pieces.filter(({length}) => length > 1);
}
