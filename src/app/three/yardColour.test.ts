import {ConcreteMean, ConcreteTint, YardPaving} from "~/app/three/yardColour";

it('the piece of concrete has on average the color of the paving around it', () => {
	const piece = ConcreteMean.map((mean, i) => mean * ConcreteTint[i]);

	// `groundSoil` takes three quarters of the paving and the rest from the brightness of the same picture
	YardPaving.forEach((paving, i) => expect(Math.abs(piece[i] - paving)).toBeLessThan(0.035));
	// the same warmth: the grey of the picture looked blue beside the earth (#990)
	expect(piece[0] - piece[2]).toBeCloseTo((YardPaving[0] - YardPaving[2]) * 0.75, 2);
});

it('makes it a little warmer and hardly darker', () => {
	expect(Math.min(...ConcreteTint)).toBeGreaterThan(0.85);
	expect(Math.max(...ConcreteTint)).toBeLessThan(1);
});
