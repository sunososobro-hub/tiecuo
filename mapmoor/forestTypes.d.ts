/** Of a wood, in the numbers of the grid. 0: nobody says, so a game does what it did before. Numbers are only ever added */
export declare const ForestTypes: {
    readonly broadleaved: 1;
    /** Needle-leaved and not planted: pines, and high up cypresses, hemlocks and firs */
    readonly conifer: 2;
    readonly plantedConifer: 3;
    /** Broadleaved and needle-leaved trees side by side */
    readonly mixed: 4;
    readonly plantedMixed: 5;
    readonly bamboo: 6;
    /** Bamboo among trees */
    readonly mixedBamboo: 7;
    readonly mangrove: 8;
    /** Planted broadleaved trees close to the sea */
    readonly windbreak: 9;
};
export type ForestType = keyof typeof ForestTypes;
/** `ForestTypes`, for a game that got this code at run time */
export declare function getForestTypes(): typeof ForestTypes;
export declare function getForestTypeGrid(): {
    size: number;
};
export interface ForestTypeShape {
    /** Name of a `ForestType`; others are passed over */
    kind: string;
    /** Rings of points, 0 to 1 from the north-west corner of the tile: to the east, to the south */
    rings: readonly (readonly (readonly [number, number])[])[];
}
/** One number of `ForestTypes` for every cell, by what its middle lies in. null where nothing is said about the tile */
export declare function createForestTypes(shapes: readonly ForestTypeShape[]): Uint8Array | null;
/** The number of `ForestTypes` at a place in the tile, from 0 to 1 towards the north and the east */
export declare function readForestType(grid: Uint8Array | null | undefined, north: number, east: number): number;
/** The trees a wood is made of. Only ever added to */
export type ForestStand = 'broadleaved' | 'cedar' | 'pine' | 'cypress' | 'hemlock' | 'fir' | 'bamboo' | 'casuarina' | 'mangrove';
export type ForestStands = Partial<Record<ForestStand, number>>;
export interface ForestStandRules {
    /** From which height on what stands there, meters above the sea, from the lowest up. The first one also below */
    conifer: readonly (readonly [stand: ForestStand, from: number])[];
    plantedConifer: readonly (readonly [stand: ForestStand, from: number])[];
    /** So many meters it takes to go over from one to the next */
    blend: number;
    /** Share of the needle-leaved trees in a mixed wood, and of the bamboo where it stands among trees */
    mixed: number;
    mixedBamboo: number;
    /** Trees against the wind of the sea stand no higher than that. Meters */
    windbreak: number;
}
/**
 * The belts of the mountains of Taiwan. Cypresses stand in the clouds, hemlocks from about 2,500 m and firs from about 3,000 m on; the pines of
 * the dry slopes below. What was planted is mostly Japanese cedar, with pines low down and cypresses above it
 */
export declare const ForestStandDefaults: ForestStandRules;
export declare function getForestStandDefaults(): ForestStandRules;
/**
 * Which trees stand in a wood of this type at this height, as shares that make 1
 * @param type a number of `ForestTypes`
 * @returns null where nobody says what wood it is: then it is up to the game
 */
export declare function getForestStands(type: number, height: number, rules?: Partial<ForestStandRules>): ForestStands | null;
