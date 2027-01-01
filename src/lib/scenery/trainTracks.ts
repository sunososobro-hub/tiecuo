// The shape of the tracks of the scenery train (#1282): a bed for the pictures of sleepers and fastenings, and two rails
// with a height. Made along the middle of a track, rows of north, height of the rails' heads and east, which
// tools/train/tracks.py wrote. Meters; no three.js here

/** Meters one picture of a track is wide and long, its rails apart */
export const TrackPicture = 3.6;
/** Meters from the middle of a track to the middle of each rail, as in the pictures */
export const RailSide = 0.7525;
/** Meters from the bed up to the heads of the rails */
export const RailHeight = 0.11;

/** The bed across: meters to the right of the middle and over the heads of the rails. Its edges go down into what it lies on */
const Bed: number[][] = [[-1.8, -0.22], [-1.7, -RailHeight], [1.7, -RailHeight], [1.8, -0.22]];
/** One side of a rail, from its foot up, and its head */
const Side: number[][] = [[0.07, -RailHeight], [0.07, -0.098], [0.012, -0.082], [0.012, -0.034], [0.036, -0.028], [0.036, -0.006]];
const Head: number[][] = [[0.036, -0.006], [0.028, 0], [-0.028, 0], [-0.036, -0.006]];

export interface TrackShape {
	shape: Float32Array;
	along: Float32Array;
	uv: Float32Array;
	index: number[];
}

/** To the right of the way at each point, longer in a bend, so that what lies beside keeps its distance */
function getSides(middle: Float32Array): number[][] {
	const count = middle.length / 3;
	const ways = Array.from({length: count - 1}, (_, i) => {
		const [north, east] = [middle[i * 3 + 3] - middle[i * 3], middle[i * 3 + 5] - middle[i * 3 + 2]];
		const length = Math.hypot(north, east) || 1;

		return [north / length, east / length];
	});

	return Array.from({length: count}, (_, i) => {
		const [a, b] = [ways[Math.max(0, i - 1)], ways[Math.min(count - 2, i)]];
		const [north, east] = [a[0] + b[0], a[1] + b[1]];
		// the sum of the two is 2 cos of half the angle between them long
		const square = (north * north + east * east) / 2 || 1;

		return [-east / square, north / square];
	});
}

/**
 * Strips along a track. Each of `profiles` is a line across it, meters right and up, of which every two neighbours make a strip
 * of their own, so that the edges between them stay sharp
 */
function sweep(middle: Float32Array, along: Float32Array, at: number, profiles: number[][][]): TrackShape {
	const count = along.length;
	const sides = getSides(middle);
	const strips = profiles.flatMap(profile => profile.slice(1).map((to, i) => [profile[i], to]));
	const made: TrackShape = {
		shape: new Float32Array(strips.length * count * 6), along: new Float32Array(strips.length * count * 2),
		uv: new Float32Array(strips.length * count * 4), index: []
	};
	const far = [at % TrackPicture];

	for (let i = 1; i < count; i++) {
		far.push(far[i - 1] + Math.hypot(middle[i * 3] - middle[i * 3 - 3], middle[i * 3 + 2] - middle[i * 3 - 1]));
	}

	strips.forEach((strip, s) => {
		for (let i = 0; i < count; i++) {
			const first = (s * count + i) * 2;

			strip.forEach(([right, up], k) => {
				made.shape.set([
					middle[i * 3] + sides[i][0] * right, middle[i * 3 + 1] + up, middle[i * 3 + 2] + sides[i][1] * right
				], (first + k) * 3);
				made.along[first + k] = along[i];
				made.uv.set([right / TrackPicture + 0.5, far[i] / TrackPicture], (first + k) * 2);
			});

			if (i > 0) {
				// seen from above, front sides up
				made.index.push(first - 2, first, first - 1, first - 1, first, first + 1);
			}
		}
	});

	return made;
}

/** @param at meters from the beginning of the track, so that the sleepers go on evenly from run to run
 * @param low meters the bed lies lower than others, where it crosses one */
export const makeBed = (middle: Float32Array, along: Float32Array, at: number, low: number): TrackShape =>
	sweep(middle, along, at, [Bed.map(([right, up]) => [right, up - low])]);

/** Both rails: `head` shines, `side` rusts and is too thin to be seen from afar */
export function makeRails(middle: Float32Array, along: Float32Array): {head: TrackShape; side: TrackShape} {
	const both = (profile: number[][]): number[][][] => [-RailSide, RailSide].map(at => profile.map(([right, up]) => [at + right, up]));
	const mirrored = Side.map(([right, up]) => [-right, up]);

	return {
		head: sweep(middle, along, 0, both([...Head].reverse())),
		side: sweep(middle, along, 0, [...both([...Side].reverse()), ...both(mirrored)])
	};
}

/** Several as one, to be drawn at once */
export function joinShapes(shapes: TrackShape[]): TrackShape {
	const count = shapes.reduce((sum, {along}) => sum + along.length, 0);
	const made: TrackShape = {shape: new Float32Array(count * 3), along: new Float32Array(count), uv: new Float32Array(count * 2), index: []};
	let at = 0;

	for (const {shape, along, uv, index} of shapes) {
		const first = at;

		made.shape.set(shape, at * 3);
		made.along.set(along, at);
		made.uv.set(uv, at * 2);
		index.forEach(i => made.index.push(first + i));
		at += along.length;
	}

	return made;
}

/** Meters one picture of a viaduct's wall is long and high; its top is the top of the wall */
const WallPicture = [4, 1.75];

/** Where the picture of a wall lies on its triangles: along the line by `getDistance`, and down from the top of each */
export function layWall(shape: Float32Array, getDistance: (x: number, z: number) => number): Float32Array {
	const uv = new Float32Array(shape.length / 3 * 2);
	const first = Math.floor(getDistance(shape[0], shape[2]) / WallPicture[0]);

	for (let i = 0; i + 9 <= shape.length; i += 9) {
		const top = Math.max(shape[i + 1], shape[i + 4], shape[i + 7]);

		for (let k = 0; k < 3; k++) {
			uv[i / 9 * 6 + k * 2] = getDistance(shape[i + k * 3], shape[i + k * 3 + 2]) / WallPicture[0] - first;
			uv[i / 9 * 6 + k * 2 + 1] = (top - shape[i + k * 3 + 1]) / WallPicture[1];
		}
	}

	return uv;
}
