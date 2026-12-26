import {HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// A row cut out of a block (rowHouses.ts) becomes townhouses made of parts, where they fit inside its outline.
// The parts cannot be stretched, so what is left over stays as a gap at the ends or as a lower building behind

/** How much of a house may reach out of the outline: the outlines are about this exact */
const Slack = 0.5;
const MinRearDepth = 4;
const MinRearArea = 25;
/** Where the depth is measured, this far in from the sides of a house */
const SampleInset = 0.4;

type Point = [number, number];

/** A block or one half of it: its outline, the direction of its front, and the direction the front faces */
export interface Row {
	points: Point[];
	along: Point;
	front: Point;
}

export interface FittedRow {
	/** Middle of the front wall of every house */
	houses: Point[];
	/** What is left behind them, big enough to stand by itself */
	rear: Point[] | null;
}

const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];

/** Keeps the part of a polygon with dot(point, axis) <= limit */
function cutBehind(points: Point[], axis: Point, limit: number): Point[] {
	return points.flatMap((a, i) => {
		const b = points[(i + 1) % points.length];
		const da = dot(a, axis) - limit;
		const db = dot(b, axis) - limit;
		const result: Point[] = da <= 0 ? [a] : [];

		if ((da <= 0) !== (db <= 0)) {
			const t = da / (da - db);
			result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}

		return result;
	});
}

/** The longest stretch inside the outline on the line across it at u, from back to front */
function getStretch(points: Point[], {along, front}: Row, u: number): [number, number] | null {
	const hits: number[] = [];

	points.forEach((a, i) => {
		const b = points[(i + 1) % points.length];
		const [ua, ub] = [dot(a, along), dot(b, along)];

		if ((ua < u) !== (ub < u)) {
			hits.push(dot(a, front) + (dot(b, front) - dot(a, front)) * (u - ua) / (ub - ua));
		}
	});

	hits.sort((a, b) => a - b);
	let best: [number, number] = null;

	for (let i = 0; i + 1 < hits.length; i += 2) {
		if (!best || hits[i + 1] - hits[i] > best[1] - best[0]) {
			best = [hits[i], hits[i + 1]];
		}
	}

	return best;
}

function getArea(points: Point[]): number {
	return Math.abs(points.reduce((sum, [x, y], i) => {
		const [nx, ny] = points[(i + 1) % points.length];
		return sum + x * ny - nx * y;
	}, 0) / 2);
}

/** Null if a house of the row would not fit: then the row is left as it is, not half one thing and half another */
export default function fitRow(row: Row, scale: number): FittedRow | null {
	const {points, along, front} = row;
	const us = points.map(p => dot(p, along));
	const [start, end] = [Math.min(...us), Math.max(...us)];
	const width = HouseWidth * scale;
	const count = Math.floor((end - start + Slack * scale) / width);

	if (count < 1) {
		return null;
	}

	const houses: Point[] = [];
	let rearLimit = Infinity;

	for (let i = 0; i < count; i++) {
		const middle = (start + end) / 2 + (i - (count - 1) / 2) * width;
		const stretches = [-1, 0, 1].map(k => getStretch(points, row, middle + k * (width / 2 - SampleInset * scale)));

		if (stretches.includes(null)) {
			return null;
		}

		const back = Math.max(...stretches.map(s => s[0]));
		const face = Math.min(...stretches.map(s => s[1]));

		if (face - back < (HouseDepth - Slack) * scale) {
			return null;
		}

		houses.push([along[0] * middle + front[0] * face, along[1] * middle + front[1] * face]);
		rearLimit = Math.min(rearLimit, face - HouseDepth * scale);
	}

	const rear = cutBehind(points, front, rearLimit);
	const depth = rear.length < 3 ? 0 : (rearLimit - Math.min(...rear.map(p => dot(p, front)))) / scale;
	const isKept = depth >= MinRearDepth && getArea(rear) / scale ** 2 >= MinRearArea;

	return {houses, rear: isKept ? rear : null};
}
