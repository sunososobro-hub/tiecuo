/**
 * What may be put on a surface (mapmoor#82): grass, plants, stones and clumps of weeds ask here. What the surface is comes from the
 * materials and the map; how thick and how large something grows stays with the game.
 */
export * from './ditches';
export * from './occupied';
/** What lies on a spot, as far as what may be put there goes. The numbers can only be added to */
export declare const Surfaces: {
    /** Nothing drawn, or grass and scrub */
    readonly open: 0;
    readonly road: 1;
    /** Houses */
    readonly built: 2;
    /** Water, fields, yards, pitches, paths, rails: nothing grows by itself */
    readonly taken: 3;
};
export type Surface = typeof Surfaces[keyof typeof Surfaces];
/**
 * The surface of a picture on the ground. Null: what lies under it counts.
 * @param material what the ground is there, or null for a picture with none
 * @param use what the picture is for: `road`, `paint`, `fixture` (a thing let into the ground, as a drain cover) or another
 */
export declare function getSurface(material: string | null | undefined, use?: string | null): Surface | null;
/**
 * `grass`, `bankPlant`, `weedClump`, `woodPlant` (what grows under and beside the trees of a wood) stand upright and reach to the sides;
 * `litter`: things that were dropped; `mark`: what lies flat, as fallen leaves, stains and the weeds of cracks; `spawn`: where somebody appears
 */
export type PlacedKind = 'grass' | 'bankPlant' | 'bankStone' | 'weedClump' | 'woodPlant' | 'litter' | 'mark' | 'spawn';
export interface PlacementRule {
    /** The surfaces it may stand on. Null: it stands where the map puts it */
    on: readonly Surface[] | null;
    /** Meters it keeps from a ditch, on top of what it reaches itself */
    ditch: number;
}
export declare const PlacementRules: Readonly<Record<PlacedKind, PlacementRule>>;
/** What takes up room on the ground. Names can only be added to */
export type Occupant = 'ditch' | 'drainGrate' | 'manhole' | 'paint' | 'kerb' | 'wall' | 'floor';
/**
 * For each kind the meters that stay free between what it reaches and the footprint of the occupant.
 * Null: it may lie on it or reach over it, and that is meant so, not forgotten
 */
export type OccupantRule = Readonly<Record<PlacedKind, number | null>>;
/** A new fixture of the ground is one more line here, and one in `OccupantMaterials` when it is a material of the ground */
export declare const OccupantRules: Readonly<Record<Occupant, OccupantRule>>;
/** `OccupantRules`, for a game that got this code at run time */
export declare function getOccupantRules(): Readonly<Record<Occupant, OccupantRule>>;
/** Null for a material that is ground */
export declare function getOccupant(material: string | null | undefined): Occupant | null;
/** `PlacementRules`, for a game that got this code at run time */
export declare function getPlacementRules(): Readonly<Record<PlacedKind, PlacementRule>>;
export declare function mayStand(kind: PlacedKind, surface: Surface): boolean;
