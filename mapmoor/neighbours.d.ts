import type { VectorFeatureCollection, VectorPolyline } from './vector.js';
/** What can be a neighbour. 'building' has its parts with it, 'roadway' is for cars, 'path' is every other way */
export type NeighbourKind = 'building' | 'roadway' | 'path' | 'waterway' | 'water' | 'forest' | 'farmland' | 'park' | 'paved';
/** One reason for (or, with a negative weight, against) the first type. Each gives 0 to 1, times `weight`. Meters */
export type Evidence = {
    weight: number;
} & (
/** From nothing at `none` meters from the edge of the nearest one up to 1 at `full` */
{
    near: NeighbourKind;
    full: number;
    none: number;
} | 
/** How many of them lie within `within` meters: 1 from `full` on. A single farm is not a village */
{
    count: NeighbourKind;
    within: number;
    full: number;
} | 
/** On such ground */
{
    inside: NeighbourKind;
} | 
/** Near a loose end of such a line that stops beside a road: it goes on in a pipe. The tiles leave out what is under the ground */
{
    pipeUnder: NeighbourKind;
    within: number;
    none: number;
});
/** What a line gets with its type. `width` only where the map gives none */
export interface JudgedType {
    type: string;
    width?: number;
    /** Meters of water in it */
    waterDepth?: number;
    /** What it is made of, a name of `MaterialNames` */
    material?: string;
}
export interface NeighbourRule {
    name: string;
    /** The lines it is about: their kind, and the class the map gives them (`waterwayType` or `pathClass`) */
    kind: 'waterway' | 'path';
    judged: readonly string[];
    /** The map says it already: 1 is the first type, 0 the second. They keep their tag and have a say in what is joined to them */
    tagged?: Readonly<Record<string, 0 | 1>>;
    /** Wider ones are left alone. Meters */
    maxWidth?: number;
    /** Those with a `surface` tag are left alone */
    isSurfaceTrusted?: boolean;
    evidence: readonly Evidence[];
    /** A place is judged with what lies so many meters up and down the line, the near more than the far */
    window: number;
    /** The first type from this sum on, the second below it */
    threshold: number;
    first: JudgedType;
    second: JudgedType;
}
/** What `typeLines` adds to the descriptor of a line */
export interface Judgement extends JudgedType {
    rule: string;
    /** 0 to 1: how far from the other answer */
    confidence: number;
}
/** What one tile has to say as a neighbour. Plain data, much smaller than the tile */
export interface Surroundings {
    readonly shapes: object;
}
/** A stream among houses, along streets and in pipes is a concrete ditch; in the hills it stays a stream */
export declare const waterwayRule: NeighbourRule;
/** `highway=path` without a surface: paved between houses, bare earth out in the land */
export declare const pathRule: NeighbourRule;
/** All the rules there are. More can come: a game that wants certain ones names them */
export declare const neighbourRules: readonly NeighbourRule[];
/** The `type` tags to read of a tile that is only a neighbour, for `getFeaturesOfTypes`: everything a `NeighbourKind` is made of */
export declare function getNeighbourTileTypes(): string[];
/** `map`: a tile of zoom 16 as a `VectorReader` gives it, with its nodes moved to Mercator meters, x to the north, y to the east */
export declare function getSurroundings(map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>): Surroundings;
/** How far a rule looks, in meters */
export declare function getReach(rule: NeighbourRule): number;
/** Which of the eight tiles around are needed, as [x, y] steps of the tile numbers; none when there is nothing to judge near that side */
export declare function getTilesToAsk(own: Surroundings, tileY: number, rules?: readonly NeighbourRule[]): [number, number][];
export interface NeighbourTile {
    /** Steps of the tile numbers, as `getTilesToAsk` gives them */
    dx: number;
    dy: number;
    surroundings: Surroundings;
}
/**
 * The lines of a tile, cut where their type changes, with `descriptor.judged` on those a rule is about, and the width and `material`
 * that go with it. Lines no rule is about are the same objects as before, and so is the whole list if there is none.
 * A tile around that is missing is taken for empty land.
 */
export declare function typeLines(map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>, tileY: number, around?: readonly NeighbourTile[], { rules, own }?: {
    rules?: readonly NeighbourRule[];
    own?: Surroundings;
}): VectorPolyline[];
