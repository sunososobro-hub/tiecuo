import Vec2 from "~/lib/math/Vec2";
import SeededRandom from "~/lib/math/SeededRandom";

// The map only says "farmland": some of the plots are planted with betel palms or bananas. All sizes are in meters

interface Crop {
	type: 'betelPalm' | 'banana';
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
/** One farmland plot in four has betel palms, one in twelve has bananas */
const PlotKinds: (Crop | null)[] = [BetelPalms, Bananas, null, null, BetelPalms, null, null, null, BetelPalms, null, null, null];
const Margin = 1.5;

/** What grows on a plot and where, in the units of the rings. Null for most plots. The first ring is the outline, the rest are holes */
export function getOrchard(id: number, rings: Vec2[][], mercatorScale: number, tileSize: number): Orchard | null {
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

			if ([[0, 0], [-margin, 0], [margin, 0], [0, -margin], [0, margin]].every(([dx, dy]) => isInside(x + dx, y + dy))) {
				plants.push({x, y, scale: small + (big - small) * rnd.generate()});
			}
		}
	}

	return plants.length > 0 ? {type: crop.type, plants} : null;
}
