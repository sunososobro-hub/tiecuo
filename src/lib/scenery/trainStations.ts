import type {LineData} from "~/lib/scenery/train";

// The stations of the scenery train (#1328): how the pictures lie on their walls, floors and roofs, and where the models of
// the library stand in them. tools/train/stations.py says which face is which and where a thing stood; no picture here.
// Meters, x to the north and z to the east

/** How a picture lies on a face: `wall` upright from the floor of the platform, `floor` along the line, `slope` down a roof, `strip` across a narrow band, `cast` as lib/scenery/trainConcrete.ts has it */
export type Lay = 'cast' | 'wall' | 'floor' | 'slope' | 'strip';

/** What stands at a station: what, d, and its two ends x, y, z and x, z. The passengers are on the right of the way from one to the other */
export type Fitting = ['gate' | 'bench' | 'board' | 'beam' | 'window', number, number, number, number, number, number];

/** The axes of a station: its middle on the line, the way the line goes there, and the height of its platforms as in `path` */
export interface StationFrame {name: string; distance: number; x: number; z: number; north: number; east: number; floor: number}

export interface GateSettings {
	/** Meters from the middle of the train that stands at a station to its doorways, towards the far end of the line */
	doors: number[];
	/** Meters a wing slides, and the seconds it takes */
	slide: number;
	seconds: number;
}

/** Meters one model is long, as meshmoor has it */
export const GateLength = 4;
/** Meters from a station within which a height is that of its platforms */
const Near = 130;

export function getStationFrames({stations, path, platforms}: Pick<LineData, 'stations' | 'path' | 'platforms'>): StationFrame[] {
	return stations.map(({name, distance}) => {
		const next = Math.max(1, Math.min(path.length - 1, path.findIndex(([d]) => d >= distance)));
		const [[a, ax, az, ay], [b, bx, bz, by]] = [path[next - 1], path[next]];
		const share = (distance - a) / (b - a);
		const length = Math.hypot(bx - ax, bz - az);
		const rail = ay + (by - ay) * share;
		const floors = platforms.filter(({d, y}) => Math.abs(d - distance) < Near && y - rail > 0.5 && y - rail < 1.6)
			.map(({y}) => y).sort((p, q) => p - q);

		return {
			name, distance, x: ax + (bx - ax) * share, z: az + (bz - az) * share,
			north: (bx - ax) / length, east: (bz - az) / length, floor: floors[floors.length >> 1] ?? rail + 1
		};
	});
}

export const findFrame = (frames: StationFrame[], d: number): StationFrame =>
	frames.reduce((best, frame) => Math.abs(frame.distance - d) < Math.abs(best.distance - d) ? frame : best);

/**
 * Where a picture of `tile` meters lies on the triangles of `shape`, whose zero is (x, z). Counted along the station and
 * across it, so that it runs on from one piece to the next. v is down the picture
 */
export function layFaces(shape: Float32Array, x: number, z: number, lay: Lay, tile: number, frame: StationFrame): Float32Array {
	const uv = new Float32Array(shape.length / 3 * 2);
	const {north, east} = frame;
	const along = (i: number): number => (shape[i] + x - frame.x) * north + (shape[i + 2] + z - frame.z) * east;
	const across = (i: number): number => (shape[i + 2] + z - frame.z) * north - (shape[i] + x - frame.x) * east;

	for (let i = 0; i + 9 <= shape.length; i += 9) {
		const corners = [i, i + 3, i + 6];
		const points = corners.map(at => [along(at), shape[at + 1], across(at)]);
		const [b, c] = [1, 2].map(k => points[k].map((value, axis) => value - points[0][axis]));
		// the way it faces: along, up, across
		const face = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
		const size = Math.hypot(face[0], face[1], face[2]) || 1;
		const [ahead, up, side] = face.map(value => value / size * (face[1] < 0 ? -1 : 1));
		let place: (point: number[]) => [number, number];

		if (lay === 'strip') {
			// half of the picture is as wide as the strip; its edge is told by the longest side that is not the diagonal
			const sides = [[0, 1], [1, 2], [2, 0]].map(([p, q]) => [points[q][0] - points[p][0], points[q][2] - points[p][2]])
				.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
			const long = Math.hypot(sides[1][0], sides[1][1]) || 1;
			const off = ([a, , s]: number[]): number => (s * sides[1][0] - a * sides[1][1]) / long * Math.sign(sides[1][0] || 1);
			const least = Math.min(...points.map(off));

			place = (point): [number, number] => [point[0] / tile, (off(point) - least) / (tile / 2)];
		} else if (lay === 'slope' && up > 0.3) {
			const isAcross = Math.abs(side) >= Math.abs(ahead);
			const fall = isAcross ? side : ahead;
			const stretch = Math.hypot(1, fall / up) * (fall < 0 ? -1 : 1);

			place = ([a, , s]): [number, number] => [(isAcross ? a : s) / tile, (isAcross ? s : a) * stretch / tile];
		} else if (up > 0.5) {
			place = ([a, , s]): [number, number] => [s / tile, a / tile];
		} else {
			const isEnd = Math.abs(ahead) > Math.abs(side);

			place = ([a, y, s]): [number, number] => [(isEnd ? s : a) / tile, (frame.floor - y) / tile];
		}

		points.forEach((point, k) => uv.set(place(point), i / 9 * 6 + k * 2));
	}

	return uv;
}

/** One model: its middle on the floor, the way its x goes, and how much longer it is than made */
export interface Stand {
	what: Fitting[0];
	x: number; y: number; z: number;
	north: number; east: number;
	stretch: number;
	/** Opens for the train that stops here */
	isDoor: boolean;
}

/** Meters two ends lie apart at most that are one row */
const Gap = 0.7;
/** Meters beside the line within which a row of gates is that of the track the train goes on */
const Beside = 3.6;
/** Meters left between two gates that are too few for one more */
const Least = 0.5;
/** Meters the models are long that are put in a row */
const Lengths: Partial<Record<Fitting[0], number>> = {beam: 4, gate: GateLength};

/** Rows out of pieces that lie end to end: the points they go through */
function joinRows(pieces: Fitting[]): number[][][] {
	const rows = pieces.map(([, , x, y, z, toX, toZ]) => [[x, y, z], [toX, y, toZ]]);

	for (let i = 0; i < rows.length; i++) {
		for (let j = 0; j < rows.length; j++) {
			const [end, start] = [rows[i][rows[i].length - 1], rows[j][0]];

			if (i !== j && Math.hypot(end[0] - start[0], end[2] - start[2]) < Gap) {
				rows[i].push(...rows[j].slice(1));
				rows.splice(j, 1);
				i = -1;
				break;
			}
		}
	}

	return rows;
}

/** From the one end of a row to the other: the places of models of `length` meters, where `doors` are middles that have to be met */
export function fillRow(total: number, length: number, doors: number[] = []): {at: number; stretch: number; isDoor: boolean}[] {
	const met = doors.filter(at => at >= length / 2 && at <= total - length / 2).sort((a, b) => a - b);
	const ends = [0, ...met.flatMap(at => [at - length / 2, at + length / 2]), total];
	const filled = met.map(at => ({at, stretch: 1, isDoor: true}));

	for (let i = 0; i < ends.length; i += 2) {
		const room = ends[i + 1] - ends[i];
		const count = room < Least ? 0 : Math.max(1, Math.round(room / length));

		for (let k = 0; k < count; k++) {
			filled.push({at: ends[i] + room * (k + 0.5) / count, stretch: room / count / length, isDoor: false});
		}
	}

	return filled.sort((a, b) => a.at - b.at);
}

/** All models of one station. Where the train stops, the gates of its track stand before its doorways */
export function standFittings(fittings: Fitting[], frame: StationFrame, {doors}: Pick<GateSettings, 'doors'>): Stand[] {
	const mine = fittings.filter(([, d]) => Math.abs(d - frame.distance) < Near);
	const stands: Stand[] = [];

	for (const what of ['gate', 'beam'] as const) {
		for (const row of joinRows(mine.filter(([kind]) => kind === what))) {
			const lengths = row.slice(1).map(([x, , z], i) => Math.hypot(x - row[i][0], z - row[i][2]));
			const total = lengths.reduce((sum, length) => sum + length, 0);
			const find = (at: number): {x: number; z: number; north: number; east: number} => {
				let [i, rest] = [0, at];

				while (i < lengths.length - 1 && rest > lengths[i]) rest -= lengths[i++];

				const [north, east] = [(row[i + 1][0] - row[i][0]) / lengths[i], (row[i + 1][2] - row[i][2]) / lengths[i]];

				return {x: row[i][0] + north * rest, z: row[i][2] + east * rest, north, east};
			};
			// where the row passes the middle of the station, and whether it goes the way of the line
			const [first, last] = [row[0], row[row.length - 1]].map(([x, , z]) => (x - frame.x) * frame.north + (z - frame.z) * frame.east);
			const way = Math.sign(last - first);
			const middle = find(Math.max(0, Math.min(total, -first * way)));
			const isOurs = what === 'gate' &&
				Math.abs((middle.z - frame.z) * frame.north - (middle.x - frame.x) * frame.east) < Beside;

			for (const {at, stretch, isDoor} of fillRow(total, Lengths[what], isOurs ? doors.map(door => (door - first) * way) : [])) {
				stands.push({what, ...find(at), y: row[0][1], stretch, isDoor});
			}
		}
	}

	for (const [what, , x, y, z, toX, toZ] of mine) {
		if (what !== 'gate' && what !== 'beam') {
			const length = Math.hypot(toX - x, toZ - z);

			stands.push({what, x: (x + toX) / 2, y, z: (z + toZ) / 2, north: (toX - x) / length, east: (toZ - z) / length, stretch: 1, isDoor: false});
		}
	}

	return stands;
}

/** One frame of the wings, 0 shut and 1 open: only for a train that stands at its mark */
export function slideGates(share: number, isStanding: boolean, seconds: number, {seconds: most}: Pick<GateSettings, 'seconds'>): number {
	return Math.max(0, Math.min(1, share + (isStanding ? 1 : -1) * seconds / most));
}
