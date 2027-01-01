import { type GroundTriangles, type OccupantSource } from './footprints';
import { type OccupantRule, type PlacedKind } from './placement';
export type { GroundTriangles, OccupantSource } from './footprints';
export interface OccupiedSettings<P extends GroundTriangles> {
    /** Map units in a meter */
    scale: number;
    /** What lies on the ground of the tile */
    pieces?: readonly P[];
    /** What the triangle that starts at this vertex is, or null for plain ground. See `getOccupant` */
    getOccupant?: (piece: P, vertex: number) => string | null;
    /** The openings of ditches with a depth: x and z of the corners */
    trenches?: Float32Array | null;
    /** Whoever knows of more: the walls of the game, or the lines of `createDitchLines` */
    sources?: readonly OccupantSource[];
    /** `getOccupantRules()`, or that and more */
    rules?: Readonly<Record<string, OccupantRule>>;
}
/** What takes up room on one tile. Places are in its coordinates, reaches in map units too */
export declare class Occupied {
    /** Those a kind keeps off at all, with the map units that stay free */
    private readonly asked;
    constructor(sources: readonly OccupantSource[], rules: Readonly<Record<string, OccupantRule>>, scale: number);
    /** @param radius how far it reaches to the sides, its leaves too */
    mayStand(kind: PlacedKind, x: number, z: number, radius: number): boolean;
}
export declare function createOccupied<P extends GroundTriangles>({ scale, pieces, getOccupant, trenches, sources, rules }: OccupiedSettings<P>): Occupied;
