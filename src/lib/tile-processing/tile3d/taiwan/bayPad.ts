/**
 * Asphalt under a parking bay of scooters (#951): beside a country road or on a slope the bay lay on open land, and the
 * grass of that land grew through the scooters. Grass does not grow on asphalt. Sizes in meters
 */

/** Over the lines, so no blade leans in from the edge */
const Margin = 0.25;

/**
 * @param at the point `across` to the side of the middle of the bay and `along` away from the road
 * @param gap from the bay to the edge of the asphalt, closed too
 */
export function getBayPad(at: (across: number, along: number) => number[], width: number, depth: number, gap: number): [number, number][] {
	const [w, front, back] = [width / 2 + Margin, -depth / 2 - gap, depth / 2 + Margin];

	return [at(-w, front), at(w, front), at(w, back), at(-w, back), at(-w, front)].map(([x, z]) => [x, z]);
}
