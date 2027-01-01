// The concrete before houses is drawn twice: as a piece of its own with a picture (`Concrete`), and around that piece by the ground,
// which mixes its paving itself (`groundSoil`). They have to look alike, or the piece lies there as a grey patch with straight edges (#990)

type Colour = [number, number, number];

/** The paving of the ground, as the picture holds its colors: not linear */
export const YardPaving: Colour = [0.53, 0.5, 0.43];
/** What the ground takes of the brightness of its picture of concrete, see `groundSoil` in partmoor */
const Slab = 0.25;
/** The mean of `base/textures/terrain/concrete_c.webp`. Measure it anew when that picture changes */
export const ConcreteMean: Colour = [0.557, 0.545, 0.514];
const brightness = ConcreteMean[0] * 0.3 + ConcreteMean[1] * 0.6 + ConcreteMean[2] * 0.1;

/** The picture of a piece of concrete times this has on average the color of the ground beside it */
export const ConcreteTint = YardPaving.map((paving, i) => (paving * (1 - Slab) + brightness * Slab) / ConcreteMean[i]) as Colour;
