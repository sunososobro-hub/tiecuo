/**
 * What may be put on a surface (mapmoor#82): grass, plants, stones and clumps of weeds ask here. What the surface is comes from the
 * materials and the map; how thick and how large something grows stays with the game.
 */
export * from './ditches';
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
 * @param use what the picture is for: `road`, `paint` or another
 */
export declare function getSurface(material: string | null | undefined, use?: string | null): Surface | null;
export type PlacedKind = 'grass' | 'bankPlant' | 'bankStone' | 'weedClump';
export interface PlacementRule {
    /** The surfaces it may stand on. Null: it stands where the map puts it */
    on: readonly Surface[] | null;
    /** Meters it keeps from a ditch, on top of what it reaches itself */
    ditch: number;
}
export declare const PlacementRules: Readonly<Record<PlacedKind, PlacementRule>>;
/** The table above, for a game that got this code at run time */
export declare function getPlacementRules(): Readonly<Record<PlacedKind, PlacementRule>>;
export declare function mayStand(kind: PlacedKind, surface: Surface): boolean;
