import { Footprints, type OccupantSource } from './footprints';
/** The opening ends below the middle of the rim (`UnderRim`): so much of the rim lies outside of it. Meters */
export declare const RimBeyond = 0.15;
/** Triangles on the ground, three vertices each */
export interface DitchPiece {
    /** x, y, z, all moved by `offset` (x, z) from the coordinates of the tile */
    position: Float32Array;
    offset?: [x: number, z: number];
}
/** The ditches of one tile, in its coordinates */
export declare class DitchClear extends Footprints {
    constructor();
    /**
     * Null where the tile has no ditch
     * @param trenches the openings, x and z of the corners
     * @param scale map units in a meter
     * @param isStrip whether the triangle that starts at this vertex is the flat strip of a ditch
     */
    static from<P extends DitchPiece>(trenches: Float32Array | null, pieces: readonly P[], scale: number, isStrip: (piece: P, vertex: number) => boolean): DitchClear | null;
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
/** The ditches of a map that is still lines: for who asks before the ground is made. The sides are those of the water. @param scale map units in a meter */
export declare function createDitchLines(ditches: readonly DitchLine[], scale: number): OccupantSource;
/** Takes away the clumps of weeds that would reach over something. @param mayStand for a place and how far the clump reaches, in map units */
export declare function clearWeedClumps<T extends PlacedThing>(instances: T[], mayStand: (x: number, z: number, reach: number) => boolean): T[];
/**
 * Takes away the clumps of weeds that would hang into a ditch. `clearWeedClumps` with `createOccupied` knows of other things too
 * @param rim meters beside the water that stay clear (`PlacementRules.weedClump.ditch`)
 * @param scale map units in a meter
 */
export declare function keepWeedsOffDitches<T extends PlacedThing>(instances: T[], ditches: readonly DitchLine[], scale: number, rim?: number): T[];
