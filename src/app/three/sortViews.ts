import type {Views} from "~/app/three/views";

/** Meters to where one group of instances ends and the next starts: the nearest are drawn first and hide the rest */
const Bands = [15, 40, 100, 300];
/** Smaller than this many pixels of a shadow map throws no shadow into it that anyone could see */
const LeastShadow = 0.75;

export interface SortedInstances {
	/** For each view its own instances, one view after the other */
	instances: Float32Array;
	/** For the picture and then each shadow map, nearest first: where its instances start, and how many */
	starts: number[];
	counts: number[];
}

export interface InstanceShape {
	/** Numbers for each instance: x, y, z, scale and the rest */
	stride: number;
	/** Half the size of the model at scale 1, meters */
	radius: number;
	/** From its origin to the farthest corner */
	reach: number;
	/** The scale is three numbers (wires) and not one */
	isStretched: boolean;
}

export interface Viewer {
	/** Where the camera is, in the coordinates of the instances */
	eye: {x: number; y: number; z: number};
	/** Of the picture: x, y, z, distance, pointing in, in the coordinates of the instances */
	planes: number[][];
	/** Radius over distance of the smallest thing that is drawn; 0 draws all */
	smallest: number;
	/** How far the camera may move until this is asked again, meters, and how far things may shift in the picture for each meter they are away */
	step: number;
	turn: number;
	/** Beyond so many meters some are left out, by their own turn: from there on fewer and fewer, at three times as far one in three is left. 0 for all */
	sparseFrom?: number;
	/** Meters of a pixel of each shadow map */
	texels: number[];
	/** Which shadow maps a ball may throw a shadow into, `Views` */
	getMaps: (x: number, y: number, z: number, radius: number) => Views;
}

/** 0 to 1, from the turn of a plant, which is as good as drawn by lot */
const getLot = (turn: number): number => Math.abs(turn * 97.13) % 1;
const getShare = (far: number): number => Math.max(1 / 3, 1 - (far - 1) / 3);

/**
 * Who sees which instances. A person in the street sees a quarter of what is around them, and each shadow map covers another part of the town:
 * so everybody gets their own instances, and what is behind the camera is there only for the shadow it throws.
 */
export default function sortViews(instances: Float32Array, {stride, radius, reach, isStretched}: InstanceShape, viewer: Viewer): SortedInstances {
	const {eye, planes, smallest, step, turn, texels, getMaps, sparseFrom = 0} = viewer;
	const {x: eyeX, y: eyeY, z: eyeZ} = eye;
	// A small instance cannot cast into any map, so do not project it into light space at all.
	const shadowLimits = texels.map(texel => texel * LeastShadow);
	const smallestShadow = shadowLimits.reduce((min, limit) => limit < min ? limit : min, Infinity);
	const total = instances.length / stride;
	const views = new Uint8Array(total);
	const bands = new Uint8Array(total);
	const counts = new Array(texels.length + 1).fill(0);
	const bandCounts = new Array(Bands.length + 1).fill(0);

	for (let i = 0; i < total; i++) {
		const at = i * stride;
		const x = instances[at], y = instances[at + 1], z = instances[at + 2];
		const scale = isStretched ?
			Math.max(Math.abs(instances[at + 3]), Math.abs(instances[at + 4]), Math.abs(instances[at + 5])) : instances[at + 3];
		// Coordinates are local map metres, well within the range of a squared double.
		const dx = x - eyeX, dy = y - eyeY, dz = z - eyeZ;
		const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
		const size = radius * scale;

		if (size < distance * smallest) {
			continue;
		}

		// the same ones every time: each has its own distance at which it comes
		if (sparseFrom > 0 && distance > sparseFrom && getLot(instances[at + 4]) > getShare(distance / sparseFrom)) {
			continue;
		}

		const extent = reach * scale + step;
		const far = extent + distance * turn;
		let seen = 0;
		let inPicture = true;

		for (const plane of planes) {
			if (!(plane[0] * x + plane[1] * y + plane[2] * z + plane[3] > -far)) {
				inPicture = false;
				break;
			}
		}

		if (inPicture) {
			seen = 1;

			while (bands[i] < Bands.length && distance > Bands[bands[i]]) {
				++bands[i];
			}

			++counts[0];
			++bandCounts[bands[i]];
		}

		if (size > smallestShadow) {
			const maps = getMaps(x, y, z, extent);

			for (let map = 0; map < texels.length; map++) {
				if (maps & 2 << map && size > shadowLimits[map]) {
					seen |= 2 << map;
					++counts[map + 1];
				}
			}
		}

		views[i] = seen;
	}

	const starts = counts.map((_, view) => counts.slice(0, view).reduce((sum, count) => sum + count, 0));
	const nextInBand = bandCounts.map((_, band) => bandCounts.slice(0, band).reduce((sum, count) => sum + count, 0));
	const next = [...starts];
	const sorted = new Float32Array((starts[texels.length] + counts[texels.length]) * stride);

	for (let i = 0; i < total; i++) {
		for (let view = 0, left = views[i]; left > 0; view++, left >>= 1) {
			if (left & 1) {
				const to = (view === 0 ? nextInBand[bands[i]]++ : next[view]++) * stride;
				const from = i * stride;

				// a handful of numbers: quicker than `set` with a view on them
				for (let k = 0; k < stride; k++) {
					sorted[to + k] = instances[from + k];
				}
			}
		}
	}

	return {instances: sorted, starts, counts};
}
