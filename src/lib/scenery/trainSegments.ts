import type {LineData, TrainChunk, TrainSegment} from "~/lib/scenery/train";
import type {Alignment} from "~/lib/scenery/trainGround";

// The shapes of the scenery train (#1163) come in segments, fetched as one comes near and let go far behind. No picture
// and no network here: three/train/line.ts says how a file is fetched and what is made of it

/** Meters of a chunk along the line */
const ChunkLength = 200;

/** `count` vertices from `first` of a segment's file: meters from the chunk's origin, and meters along the line of each */
export function unpackShape(rows: Int16Array, first: number, count: number, base: number): {shape: Float32Array; along: Float32Array} {
	const shape = new Float32Array(count * 3);
	const along = new Float32Array(count);

	for (let i = 0; i < count; i++) {
		const at = (first + i) * 4;
		shape.set([rows[at] / 100, rows[at + 1] / 100, rows[at + 2] / 100], i * 3);
		along[i] = base + (rows[at + 3] & 0xffff) / 4;
	}

	return {shape, along};
}

/** Meters a switch is beside the middle of the track it belongs to, at most, and between two that are one */
const Beside = 2.3;
const Apart = 8;

/** Where on the line another track comes in or leaves: meters along it. The reference lays such tracks a little lower */
export function findSwitches(chunk: Pick<TrainChunk, 'x' | 'z' | 'tracks'>, rows: Int16Array, base: number, line: Pick<Alignment, 'find'>): number[] {
	const found: number[] = [];

	for (const [, first, count, , low] of chunk.tracks) {
		if (low <= 0) {
			continue;
		}

		const {shape} = unpackShape(rows, first, count, base);

		for (const i of [0, count - 1]) {
			const beside = line.find(chunk.x + shape[i * 3], chunk.z + shape[i * 3 + 2]);

			if (beside && Math.abs(beside.right) < Beside && !found.some(d => Math.abs(d - beside.d) < Apart)) {
				found.push(beside.d);
			}
		}
	}

	return found;
}

/** The segment and its chunk that cover d meters along the line; no chunk where nothing is drawn */
export function findChunk(line: Pick<LineData, 'from' | 'to' | 'segments'>, d: number): {segment: TrainSegment; chunk: TrainChunk | null} {
	const at = Math.max(line.from, Math.min(line.to - 0.01, d));
	const segment = line.segments.find(s => at < s.to) ?? line.segments[line.segments.length - 1];

	return {segment, chunk: segment.chunks.find(c => at >= c.from && at < c.from + ChunkLength) ?? null};
}

/** Meters from (x, z), north and east of the line's origin, to the nearest chunk of a segment */
export const getSegmentGap = (segment: TrainSegment, x: number, z: number): number =>
	segment.chunks.reduce((gap, chunk) => Math.min(gap, Math.hypot(chunk.x - x, chunk.z - z)), Infinity);

/**
 * How fast the train may go: not at all onto track that is not there yet, slowly while the track or the map farther
 * ahead is missing
 */
export function getSpeedLimit(isNextThere: boolean, isAheadThere: boolean, max: number, slow: number): number {
	return !isNextThere ? 0 : isAheadThere ? max : slow;
}

/** Seconds before a file that did not come is asked for again */
const Retry = 5;

export default class TrainSegments<T> {
	private readonly held: Map<TrainSegment, T> = new Map();
	private readonly asked: Set<TrainSegment> = new Set();
	private readonly failed: Map<TrainSegment, number> = new Map();
	private clock: number = 0;

	/**
	 * @param load meters round the camera within which a segment is fetched
	 * @param drop meters beyond which it is let go again
	 */
	public constructor(
		private readonly segments: TrainSegment[],
		private readonly fetchRows: (file: string) => Promise<Int16Array>,
		private readonly make: (segment: TrainSegment, rows: Int16Array) => T,
		private readonly unmake: (made: T) => void,
		private readonly load: number,
		private readonly drop: number
	) {}

	public get(segment: TrainSegment): T | null {
		return this.held.get(segment) ?? null;
	}

	public get all(): T[] {
		return Array.from(this.held.values());
	}

	/** (x, z) is where the camera is, north and east of the line's origin */
	public update(x: number, z: number, seconds: number): void {
		this.clock += seconds;

		for (const segment of this.segments) {
			const gap = getSegmentGap(segment, x, z);

			if (gap > this.drop && this.held.has(segment)) {
				this.unmake(this.held.get(segment));
				this.held.delete(segment);
			}

			if (gap < this.load && !this.held.has(segment) && !this.asked.has(segment) && !(this.failed.get(segment) > this.clock)) {
				this.asked.add(segment);
				this.fetchRows(segment.file).then(rows => {
					this.held.set(segment, this.make(segment, rows));
				}).catch(error => {
					console.error('train segment:', error);
					this.failed.set(segment, this.clock + Retry);
				}).then(() => this.asked.delete(segment));
			}
		}
	}
}
