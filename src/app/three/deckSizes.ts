// Meters of a bridge deck (bridges.ts), for who has to get under one without loading the bridges

export const RoadSlab = 0.8;
export const FootSlab = 0.25;
/** Decks lie a little above the ground where the ramp begins, so that neither shows through the other */
export const DeckLift = 0.06;

/** From the underside to the height a deck is given, which is `DeckLift` under its top */
export const RoadThickness = RoadSlab - DeckLift;
export const FootThickness = FootSlab - DeckLift;
