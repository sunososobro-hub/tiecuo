/** Something that takes up room, and who can say where */
export interface OccupantSource {
    /** Its line in the table of rules */
    readonly occupant: string;
    /** Whether it lies within `reach` map units of the place */
    isNear(x: number, z: number, reach: number): boolean;
}
/** Triangles on the ground, three vertices each */
export interface GroundTriangles {
    /** x, y, z, all moved by `offset` (x, z) from the coordinates of the tile */
    position: Float32Array;
    offset?: [x: number, z: number];
}
/** x, z of the corners of the triangle that starts at a vertex, in the coordinates of the tile */
export declare function getCorners({ position, offset: [dx, dz] }: GroundTriangles, vertex: number): number[];
/** Everything of one occupant on one tile, in its coordinates */
export declare class Footprints implements OccupantSource {
    readonly occupant: string;
    /** x, z of three corners, one triangle after the other */
    private readonly corners;
    /** What each triangle adds to the reach. Map units */
    private readonly rims;
    private widestRim;
    private readonly cells;
    constructor(occupant: string);
    get isEmpty(): boolean;
    /** @param rim so much of it lies outside of the triangle. Map units */
    add(corners: number[], rim?: number): void;
    isNear(x: number, z: number, reach: number): boolean;
    /** Every square of `size` map units whose middle it is near, once, as row (x) and column (z) of such squares */
    forEachNear(size: number, reach: number, found: (row: number, column: number) => void): void;
}
