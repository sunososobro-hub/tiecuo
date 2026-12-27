import Vec2 from "~/lib/math/Vec2";
import SeededRandom from "~/lib/math/SeededRandom";

// The map only says "farmland": some of the plots are planted with betel palms or bananas, some are rice
// paddies, and on the low hills some have gone back to acacia (相思樹). All sizes are in meters

interface Crop {
	type: 'betelPalm' | 'banana' | 'rice' | 'acacia';
	spacing: number;
	jitter: number;
	/** Plants differ in size between these two */
	scale: readonly [number, number];
}

export interface Orchard {
	type: Crop['type'];
	plants: {x: number; y: number; scale: number}[];
}

const BetelPalms: Crop = {type: 'betelPalm', spacing: 4.5, jitter: 0.6, scale: [1, 1]};
const Bananas: Crop = {type: 'banana', spacing: 3, jitter: 0.9, scale: [0.75, 1.15]};
const Rice: Crop = {type: 'rice', spacing: 2.1, jitter: 0, scale: [1, 1]};
const Acacias: Crop = {type: 'acacia', spacing: 7, jitter: 3.5, scale: [0.7, 1.1]};
/** One farmland plot in four has betel palms, one in twelve has bananas, one in six rice, one in six acacia */
const PlotKinds: (Crop | null)[] = [BetelPalms, Bananas, Rice, null, BetelPalms, Acacias, Rice, null, BetelPalms, Acacias, null, null];
const Margin = 1.5;
/** Plants keep this far from the walls of houses, so that no leaves go through them */
const HouseClearance = 2;
/** Houses are looked up in squares of this size */
const BucketSize = 20;

/** Tells if a point is in a house or too close to one. The outlines are in the units of the result's points */
export function getHouseTest(outlines: Vec2[][], mercatorScale: number): (x: number, y: number) => boolean {
	const distance = HouseClearance * mercatorScale;
	const size = BucketSize * mercatorScale;
	const buckets = new Map<string, Vec2[][]>();

	for (const outline of outlines) {
		const xs = outline.map(p => p.x);
		const ys = outline.map(p => p.y);

		for (let i = Math.floor((Math.min(...xs) - distance) / size); i <= Math.floor((Math.max(...xs) + distance) / size); i++) {
			for (let j = Math.floor((Math.min(...ys) - distance) / size); j <= Math.floor((Math.max(...ys) + distance) / size); j++) {
				const key = `${i},${j}`;

				if (!buckets.has(key)) {
					buckets.set(key, []);
				}

				buckets.get(key).push(outline);
			}
		}
	}

	return (x, y): boolean => (buckets.get(`${Math.floor(x / size)},${Math.floor(y / size)}`) ?? []).some(outline => {
		let inside = false;

		for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
			const [a, b] = [outline[i], outline[j]];

			if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) {
				inside = !inside;
			}

			const [dx, dy] = [b.x - a.x, b.y - a.y];
			const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));

			if (Math.hypot(x - a.x - dx * t, y - a.y - dy * t) < distance) {
				return true;
			}
		}

		return inside;
	});
}

/**
 * The ground decides too, by the heights of the plants in metres: paddies are flat and low, acacia is of the low hills
 */
export function suitsGround(type: Orchard['type'], heights: ArrayLike<number>): boolean {
	let [low, high, sum] = [Infinity, -Infinity, 0];

	for (let i = 0; i < heights.length; i++) {
		low = Math.min(low, heights[i]);
		high = Math.max(high, heights[i]);
		sum += heights[i];
	}

	const mean = sum / heights.length;

	if (type === 'rice') {
		return high - low < 4 && mean < 600;
	}

	return type !== 'acacia' || (mean > 40 && mean < 900);
}

/** What grows on a plot and where, in the units of the rings. Null for most plots. The first ring is the outline, the rest are holes */
export function getOrchard(
	id: number,
	rings: Vec2[][],
	mercatorScale: number,
	tileSize: number,
	isHouse: (x: number, y: number) => boolean = (): boolean => false
): Orchard | null {
	const crop = PlotKinds[Math.floor(new SeededRandom(id).generate() * 1000) % PlotKinds.length];

	if (!crop) {
		return null;
	}

	const isInside = (x: number, y: number): boolean => {
		let inside = false;

		// Every ring flips it, so holes come out again
		for (const ring of rings) {
			for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
				const [a, b] = [ring[i], ring[j]];

				if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) {
					inside = !inside;
				}
			}
		}

		return inside;
	};
	const step = crop.spacing * mercatorScale;
	const margin = Margin * mercatorScale;
	const xs = rings[0].map(p => p.x);
	const ys = rings[0].map(p => p.y);
	const plants: Orchard['plants'] = [];
	const [small, big] = crop.scale;

	// A grid shared by all tiles, so a plot cut in two still lines up
	for (let i = Math.ceil(Math.max(0, Math.min(...xs)) / step); i * step < Math.min(tileSize, Math.max(...xs)); i++) {
		for (let j = Math.ceil(Math.max(0, Math.min(...ys)) / step); j * step < Math.min(tileSize, Math.max(...ys)); j++) {
			const rnd = new SeededRandom(i * 7919 + j * 104729 + id % 10007);
			const x = i * step + (rnd.generate() - 0.5) * crop.jitter * mercatorScale;
			const y = j * step + (rnd.generate() - 0.5) * crop.jitter * mercatorScale;

			if ([[0, 0], [-margin, 0], [margin, 0], [0, -margin], [0, margin]].every(([dx, dy]) => isInside(x + dx, y + dy)) && !isHouse(x, y)) {
				plants.push({x, y, scale: small + (big - small) * rnd.generate()});
			}
		}
	}

	return plants.length > 0 ? {type: crop.type, plants} : null;
}
