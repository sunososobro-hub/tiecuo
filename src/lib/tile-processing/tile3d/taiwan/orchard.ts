import Vec2 from "~/lib/math/Vec2";
import SeededRandom from "~/lib/math/SeededRandom";

// The map only says "farmland": some of the plots are planted as betel palm orchards. All sizes are in meters

/** One farmland plot in this many is an orchard */
const OrchardShare = 4;
const Spacing = 4.5;
const Jitter = 0.6;
const Margin = 1.5;

/** Where the palms of a plot stand, in the units of the rings. Empty for most plots. The first ring is the outline, the rest are holes */
export function getOrchardPoints(id: number, rings: Vec2[][], mercatorScale: number, tileSize: number): Vec2[] {
	if (Math.floor(new SeededRandom(id).generate() * 1000) % OrchardShare !== 0) {
		return [];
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
	const step = Spacing * mercatorScale;
	const margin = Margin * mercatorScale;
	const xs = rings[0].map(p => p.x);
	const ys = rings[0].map(p => p.y);
	const points: Vec2[] = [];

	// A grid shared by all tiles, so a plot cut in two still lines up
	for (let i = Math.ceil(Math.max(0, Math.min(...xs)) / step); i * step < Math.min(tileSize, Math.max(...xs)); i++) {
		for (let j = Math.ceil(Math.max(0, Math.min(...ys)) / step); j * step < Math.min(tileSize, Math.max(...ys)); j++) {
			const rnd = new SeededRandom(i * 7919 + j * 104729 + id % 10007);
			const x = i * step + (rnd.generate() - 0.5) * Jitter * mercatorScale;
			const y = j * step + (rnd.generate() - 0.5) * Jitter * mercatorScale;

			if ([[0, 0], [-margin, 0], [margin, 0], [0, -margin], [0, margin]].every(([dx, dy]) => isInside(x + dx, y + dy))) {
				points.push(new Vec2(x, y));
			}
		}
	}

	return points;
}
