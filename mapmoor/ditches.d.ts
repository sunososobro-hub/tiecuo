/** The opening ends below the middle of the rim (`UnderRim`): so much of the rim lies outside of it. Meters */
export declare const RimBeyond = 0.15;
/** Triangles on the ground, three vertices each */
export interface DitchPiece {
    /** x, y, z, all moved by `offset` (x, z) from the coordinates of the tile */
    position: Float32Array;
    offset?: [x: number, z: number];
}
/** The ditches of one tile, in its coordinates */
export declare class DitchClear {
    /** x, z of three corners, one triangle after the other */
    private readonly corners;
    /** What each triangle adds to the reach. Map units */
    private readonly rims;
    private readonly cells;
    /**
     * Null where the tile has no ditch
     * @param trenches the openings, x and z of the corners
     * @param scale map units in a meter
     * @param isStrip whether the triangle that starts at this vertex is the flat strip of a ditch
     */
    static from<P extends DitchPiece>(trenches: Float32Array | null, pieces: readonly P[], scale: number, isStrip: (piece: P, vertex: number) => boolean): DitchClear | null;
    /** Whether a ditch lies within `reach` map units of the place */
    isNear(x: number, z: number, reach: number): boolean;
    /** Every square of `size` map units whose middle a ditch is near, as row (x) and column (z) of such squares */
    forEachNear(size: number, reach: number, found: (row: number, column: number) => void): void;
    private add;
}
/** The same as `DitchClear.from` */
export declare function createDitchClear<P extends DitchPiece>(trenches: Float32Array | null, pieces: readonly P[], scale: number, isStrip: (piece: P, vertex: number) => boolean): DitchClear | null;
/** A thing of the map that may be a clump of weeds */
export interface PlacedThing {
    type: string;
    instanceType?: string;
    x: number;
    z: number;
    /** Already in map units, of the cluster of `ClusterHalf` meters to each side */
    scale?: number;
}
/** A line of the map that is a ditch: `x` of a node is x, `y` is z. Width in meters */
export interface DitchLine {
    nodes: readonly {
        x: number;
        y: number;
    }[];
    descriptor: {
        width?: number;
    };
}
/**
 * Takes away the clumps of weeds that would hang into a ditch
 * @param rim meters beside the water that stay clear (`PlacementRules.weedClump.ditch`)
 * @param scale map units in a meter
 */
export declare function keepWeedsOffDitches<T extends PlacedThing>(instances: T[], ditches: readonly DitchLine[], scale: number, rim?: number): T[];
