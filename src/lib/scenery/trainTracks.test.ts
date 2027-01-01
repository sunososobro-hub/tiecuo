import {joinShapes, makeBed, makeRails, RailHeight, RailSide, TrackPicture, layWall} from "~/lib/scenery/trainTracks";
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import {unpackShape} from "~/lib/scenery/trainSegments";
import type {LineData} from "~/lib/scenery/train";

const Folder = path.join(__dirname, '../../resources/train');
const line: LineData = JSON.parse(fs.readFileSync(path.join(Folder, 'line.json'), 'utf8'));
const runs = line.segments.flatMap(segment => {
	const data = zlib.gunzipSync(fs.readFileSync(path.join(Folder, segment.file)));
	const rows = new Int16Array(data.buffer, data.byteOffset, data.length / 2);

	return segment.chunks.flatMap(chunk => chunk.tracks.map(([bed, first, count, at, low]) => {
		const {shape, along} = unpackShape(rows, first, count, segment.base);

		for (let i = 0; i < count; i++) {
			shape[i * 3] += chunk.x;
			shape[i * 3 + 2] += chunk.z;
		}

		return {bed, at, low, shape, along};
	}));
});
const getLength = (shape: Float32Array): number => {
	let sum = 0;

	for (let i = 3; i < shape.length; i += 3) {
		sum += Math.hypot(shape[i] - shape[i - 3], shape[i + 2] - shape[i - 1]);
	}

	return sum;
};

describe('the tracks of the scenery train (#1282)', () => {
	test('both tracks go from one end of the line to the other, without a gap', () => {
		const isHere = (shape: Float32Array, i: number, x: number, z: number): boolean => Math.hypot(shape[i] - x, shape[i + 2] - z) < 0.05;
		// each run that no other one leads to begins a track
		const firsts = runs.filter(({shape}) => !runs.some(r => isHere(r.shape, r.shape.length - 3, shape[0], shape[2])));
		const tracks = firsts.map(first => {
			let [run, length] = [first, 0];

			while (run) {
				const {shape} = run;
				length += getLength(shape);
				run = runs.find(r => r !== run && isHere(r.shape, 0, shape[shape.length - 3], shape[shape.length - 1]));
			}

			return length;
		}).sort((a, b) => b - a);

		// the ways to the yard of 北投, and those over the switches, which the reference has no rails for
		expect(tracks.length).toBeGreaterThan(30);
		tracks.slice(0, 2).forEach(length => expect(length).toBeGreaterThan(19250));
		tracks.slice(2).forEach(length => expect(length).toBeLessThan(600));
		expect(runs.reduce((sum, {shape}) => sum + getLength(shape), 0)).toBeGreaterThan(40000);
	});

	test('the switch north of 士林 has both of its ways', () => {
		const ways = runs.filter(({along}) => along[0] < 3560 && along[along.length - 1] > 3530).length;

		expect(ways).toBeGreaterThanOrEqual(4);
	});

	test('on concrete as far as 北投, on sleepers after it, on concrete again before 淡水', () => {
		const bedAt = (d: number): Set<string> =>
			new Set(runs.filter(({along}) => along[0] <= d && along[along.length - 1] >= d).map(({bed}) => bed));

		[200, 2700, 6330, 9000, 19000].forEach(d => expect([d, ...bedAt(d)]).toEqual([d, 'slab']));
		[11000, 13400, 15170, 18000].forEach(d => expect([d, ...bedAt(d)]).toEqual([d, 'sleepers']));
	});

	test('the rails stay a gauge apart in every bend, and stand over the bed', () => {
		for (const {shape, along, at, low} of runs) {
			const {head} = makeRails(shape, along);
			const bed = makeBed(shape, along, at, low);
			const count = along.length;
			// of the head's three strips on each rail the middle one is its top
			const top = (rail: number, i: number): number[] => {
				const first = ((rail * 3 + 1) * count + i) * 6;

				return [0, 1, 2].map(k => (head.shape[first + k] + head.shape[first + 3 + k]) / 2);
			};

			for (let i = 0; i + 1 < count; i++) {
				const [a, b, next] = [top(0, i), top(1, i), top(0, i + 1)];
				const way = [next[0] - a[0], next[2] - a[2]];
				const length = Math.hypot(way[0], way[1]);

				// across the way, not along the corner
				expect(Math.abs(((b[0] - a[0]) * -way[1] + (b[2] - a[2]) * way[0]) / length - RailSide * 2)).toBeLessThan(0.02);
				expect(a[1] - bed.shape[(count + i) * 6 + 1]).toBeCloseTo(RailHeight + low, 2);
			}
		}
	});

	test('the sleepers go on evenly from one run to the next', () => {
		const middle = new Float32Array([0, 0, 0, 10, 0, 0, 20, 0, 1]);
		const {uv} = makeBed(middle, new Float32Array([0, 10, 20]), 7.3, 0);

		expect(uv[1]).toBeCloseTo((7.3 % TrackPicture) / TrackPicture, 4);
		expect(uv[5] - uv[1]).toBeCloseTo(10 / TrackPicture, 4);
		// as wide as the picture, its middle in the middle
		expect([uv[0], uv[uv.length - 2]]).toEqual([0, 1]);
	});

	test('tracks drawn at once keep their own triangles', () => {
		const made = makeBed(new Float32Array([0, 0, 0, 10, 0, 0]), new Float32Array([0, 10]), 0, 0);
		const both = joinShapes([made, made]);
		const count = made.along.length;

		expect(both.along.length).toBe(count * 2);
		expect(both.index.slice(made.index.length)).toEqual(made.index.map(i => i + count));
	});

	test('the picture of a wall hangs from its top', () => {
		const uv = layWall(new Float32Array([8, 0.7, 0, 8, -1.05, 0, 12, 0.7, 0]), x => x);

		expect(Array.from(uv, n => Math.round(n * 1000) / 1000)).toEqual([0, 0, 0, 1, 1, 0]);
	});
});
