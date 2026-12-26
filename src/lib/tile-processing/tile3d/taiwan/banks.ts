import Vec2 from "~/lib/math/Vec2";
import SeededRandom from "~/lib/math/SeededRandom";

// What grows and lies beside the running water of the map (#13): boulders along the streams of the hills, and giant
// taro along streams and ditches. All sizes are in meters

export interface BankThing {
	type: 'riverRocks' | 'giantTaro';
	x: number;
	y: number;
	scale: number;
	rotation: number;
}

/** A place on either bank is looked at this often along the water */
const Step = 9;
/** Wider waterways than this have open banks, no taro */
const TaroWidth = 3;

/** Under the ground's say, see `suitsBank`. The vertices and the result are in the units of the tile, `width` in meters */
export function getBankThings(id: number, vertices: Vec2[], width: number, mercatorScale: number, tileSize: number): BankThing[] {
	const things: BankThing[] = [];
	const step = Step * mercatorScale;
	let next = step / 2;
	let count = 0;

	for (let i = 1; i < vertices.length; i++) {
		const [a, b] = [vertices[i - 1], vertices[i]];
		const length = Math.hypot(b.x - a.x, b.y - a.y);

		for (; next < length; next += step) {
			const rnd = new SeededRandom(id % 100003 + 7919 * ++count);
			const kind = rnd.generate();
			const side = rnd.generate() < 0.5 ? -1 : 1;
			const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length];
			const isTaro = width <= TaroWidth && kind < 0.35;

			if (!isTaro && (width < 2 || kind > 0.75)) {
				continue;
			}

			// Taro stands on the bank, the boulders lie half in the water
			const out = (width / 2 + (isTaro ? 0.8 + rnd.generate() : (rnd.generate() - 0.3) * 0.8)) * mercatorScale * side;
			const x = a.x + dx * next - dy * out;
			const y = a.y + dy * next + dx * out;

			if (x < 0 || y < 0 || x >= tileSize || y >= tileSize) {
				continue;
			}

			things.push({
				type: isTaro ? 'giantTaro' : 'riverRocks',
				x,
				y,
				scale: isTaro ? 0.6 + rnd.generate() * 0.5 : Math.min(1.1, 0.35 + width * 0.05 + rnd.generate() * 0.3),
				rotation: rnd.generate() * Math.PI * 2
			});
		}

		next -= length;
	}

	return things;
}

/** The boulders are of the hills: the streams of the plains run in concrete. Taro does not grow on the high ridges */
export function suitsBank(type: BankThing['type'], height: number): boolean {
	return type === 'riverRocks' ? height > 80 : height < 1500;
}
