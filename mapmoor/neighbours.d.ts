import type { GroundChoices } from './materials';
import type { VectorArea, VectorFeatureCollection, VectorPolyline } from './vector.js';
/**
 * What can be a neighbour. 'building' has its parts with it, 'roadway' is for cars, 'path' is every other way. 'street': the roadways that are not
 * `service` or `track`, 'mainRoad' those from `tertiary` up. 'viaduct': a road or a railway on a bridge. 'basin': the water of a harbour, which is 'water' as well; 'port': its land, 'breakwater' apart.
 * 'grass': also what else the map draws of open ground (rock, a building site)
 */
export type NeighbourKind = 'building' | 'roadway' | 'path' | 'waterway' | 'water' | 'forest' | 'farmland' | 'park' | 'paved' | 'street' | 'mainRoad' | 'viaduct' | 'basin' | 'port' | 'breakwater' | 'wall' | 'sand' | 'grass';
/** What can speak for or against a type. Each gives 0 to 1. Meters */
export type Clue = 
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
} | 
/** In a block, or on a road with them on both sides, the `BlockRule` of this name says yes to. That rule has to be among those given */
{
    block: string;
} | 
/** On a strip with one of the first on this side and one of `and` right across: up to `full` meters wide 1, from `none` on nothing */
{
    between: NeighbourKind;
    and: readonly NeighbourKind[];
    full: number;
    none: number;
} | LineClue;
/** Only of a line */
export type LineClue = 
/** The map calls it one of these, as in `judged` */
{
    called: readonly string[];
} | 
/** As `near`, but only one that runs the same way, or right over it: a road that crosses does not count */
{
    along: NeighbourKind;
    full: number;
    none: number;
} | 
/** The line goes on straight for `within` meters both ways, up to where it forks: 1 if it turns by `full` degrees on the average, nothing from `none` on */
{
    straight: 'line';
    within: number;
    full: number;
    none: number;
} | 
/** The land within `within` meters is flat: 1 if its highest place is up to `full` meters over its lowest, nothing from `none` on. Nothing where the land is not known, see `measureLand` */
{
    flat: 'land';
    within: number;
    full: number;
    none: number;
};
/** One reason for (or, with a negative weight, against) the first type: a clue, times `weight`. `all`: several that have to come together, the weakest counts. `name`: for `adjustRules` */
export type Evidence = {
    weight: number;
    name?: string;
} & (Clue | {
    all: readonly (Clue & {
        name?: string;
    })[];
});
/** What a line gets with its type. `width` only where the map gives none */
export interface JudgedType {
    type: string;
    width?: number;
    /** Meters of water in it */
    waterDepth?: number;
    /** What it is made of, a name of `MaterialNames` */
    material?: string;
    /** No way of its own but a part of that ground: no lanes, no paint, nothing that stands along a road. `layQuays` lays it with the rest */
    partOf?: 'quay';
    /** Left as the map has it, without `judged` */
    isAsMapped?: boolean;
}
/** What can be said of a place that is on no line */
export type PlaceClue = Exclude<Clue, {
    pipeUnder: NeighbourKind;
} | LineClue>;
export type PlaceEvidence = {
    weight: number;
    name?: string;
} & PlaceClue;
export interface NeighbourRule {
    name: string;
    /** The lines it is about: their kind, and the class the map gives them (`waterwayType`, `pathClass` or `roadClass`) */
    kind: 'waterway' | 'path' | 'roadway';
    /** It is about what lies near one of these: nothing else is looked at. Left out: everything is */
    needs?: readonly NeighbourKind[];
    /** A tile with none of `needs` on it asks those around only beside one of these, where there can be one just over the edge */
    hints?: readonly NeighbourKind[];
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
    /** So much of the second type, or less, goes with the first where that is on both sides of it, or on one and the line ends on the other. Meters, none when left out */
    stub?: number;
    /** The first type from this sum on, the second below it */
    threshold: number;
    first: JudgedType;
    second: JudgedType;
}
/** What bare ground is: land the map says nothing about */
export interface GroundRule {
    name: string;
    kind: 'ground';
    /** As in `NeighbourRule` */
    needs: readonly NeighbourKind[];
    hints?: readonly NeighbourKind[];
    /** Only so near to one of these. Meters */
    beside: {
        kind: NeighbourKind;
        within: number;
    };
    /** Not across one of these from there: the middle of a line, or the edge of an area, also where the way ends at it */
    stoppedBy?: readonly NeighbourKind[];
    evidence: readonly PlaceEvidence[];
    /** Such ground from this sum on */
    threshold: number;
    first: JudgedType;
    /** It is asked for at the corners of so many squares a side of the tile, a power of two: 128 when left out, 4.4 m in Taiwan */
    squares?: number;
    /** Smaller pieces are left out. Square meters, 6 when left out */
    minSize?: number;
    /** The edge wanders by up to so many meters, as that of natural ground does, and breaks up over half of that. Where a street or water ends it, it stays there. Left out: 0 */
    rough?: number;
}
/** What is said of a block: by what lies along its edge, or how much of it is land of a port. 0 to 1, from `full` on 1, times `weight` */
export type BlockEvidence = {
    weight: number;
    full: number;
    name?: string;
} & ({
    edge: NeighbourKind;
} | {
    inside: 'port';
});
/**
 * Bare ground that is one piece, cut out by water, walls, streets, walks, houses and all the map draws, and is the same from edge to edge (#87).
 * What is wider than it may be is left to the other rules
 */
export interface BlockRule {
    name: string;
    kind: 'block';
    /** As in `NeighbourRule`. Of `hints` only what reaches the edge of the tile. A block that goes on to a tile with neither is left alone */
    needs: readonly NeighbourKind[];
    hints?: readonly NeighbourKind[];
    /** To the north and to the east, meters: less than 500, as nobody looks further than the next tile. And square meters */
    maxSpan: number;
    maxSize: number;
    /** Service roads and tracks cut it as streets do. Left out: they run on it */
    isCutByLanes?: boolean;
    evidence: readonly BlockEvidence[];
    threshold: number;
    first: JudgedType;
    minSize?: number;
}
/** What is said of a scrap: how much of its edge runs along that. `quay`: the concrete `layQuays` has laid by then. 0 to 1, from `full` on 1, times `weight` */
export type ScrapEvidence = {
    weight: number;
    full: number;
    name?: string;
    edge: NeighbourKind | 'quay';
};
/**
 * A small piece of bare ground that was left over between what is laid and what the map draws (#152): it goes with the ground most of its edge
 * runs along. For `layQuays`, as only that knows where the concrete ends. What lies at the edge of a tile is left alone on both sides of it
 */
export interface ScrapRule {
    name: string;
    kind: 'scrap';
    /** Square meters */
    maxSize: number;
    /** Of a strip as long and as large as it is. Meters */
    maxWidth: number;
    evidence: readonly ScrapEvidence[];
    threshold: number;
    first: JudgedType;
}
export type Rule = NeighbourRule | GroundRule | BlockRule | ScrapRule;
/** What `typeLines` adds to the descriptor of a line, and `typeGround` to that of an area */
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
/** `waterwayRule` that also knows the drains along roads far from any house (#171). In the place of the other. Needs `measureLand` */
export declare const roadDrainRule: NeighbourRule;
/** What the map calls a ditch or a drain is one of concrete near roads and houses, and one of earth out in the fields (#171) */
export declare const mappedDrainRule: NeighbourRule;
/**
 * A canal, and a wider drain, is a channel between upright walls with water in it (#171). Where the map draws its water as an area the line
 * is left alone. After `mappedDrainRule`, which has the narrow ones
 */
export declare const channelRule: NeighbourRule;
/** `highway=path` without a surface: paved between houses, bare earth out in the land */
export declare const pathRule: NeighbourRule;
/** What `typeLines` goes by when it is not told: as it has always been. The others are in `getSurroundingRules` */
export declare const neighbourRules: readonly NeighbourRule[];
/** A `service` road without a surface on a mole, a quay or a port is no road of asphalt: it is part of the concrete */
export declare const wharfRoadRule: NeighbourRule;
/** The ground of a mole from edge to edge. Along any basin `layQuays` has the first 10 m anyway */
export declare const wharfRule: GroundRule;
/** Shingle between a road and the sea (tin-apocalypse#780). The tiles do not tell the sea from a pond, or a beach from a cliff: `isAllowed` has to */
export declare const shoreRule: GroundRule;
/** Between houses that stand close together. One house in the fields has none */
export declare const yardRule: GroundRule;
/** Along a wood, away from houses and roads, its floor goes on a little */
export declare const woodsideRule: GroundRule;
/** The ground between a basin and the first street behind it is one piece of concrete, whatever its size up to a few hundred meters (#87) */
export declare const harbourRule: BlockRule;
/** Where the service roads let such a block run out into the land, it ends at them */
export declare const harbourSideRule: BlockRule;
/** `wharfRule` for a wider mole, and up to a wall on it as well. In the place of the other */
export declare const moleRule: GroundRule;
/** What these leave because it goes on along the coast for too long: between a basin and the street, the houses or the other water behind it */
export declare const apronRule: GroundRule;
/** `wharfRoadRule` that also knows the blocks of `harbourRule`: a road without a surface on one is a part of it. In the place of the other */
export declare const harbourRoadRule: NeighbourRule;
/**
 * Wedges and teeth between the concrete of a quay and a road, and holes in it. A strip along a house is the ground of the house, and one with
 * the water on its other side is a beach
 */
export declare const quayScrapRule: ScrapRule;
/** All the rules there are, for lines, for ground and for scraps of it (those go to `layQuays`). More can come: a game names those it wants. Of two about the same thing the first counts */
export declare function getSurroundingRules(): readonly Rule[];
/** Other numbers for a rule, by its name; for a piece of evidence by the name that has, or what it is about (`building` for `{near: 'building'}`), and `viaduct.flat` for one of several that come together */
export type RuleChanges = Readonly<Record<string, Partial<Record<'threshold' | 'window' | 'stub' | 'maxWidth' | 'squares' | 'minSize' | 'rough' | 'maxSpan' | 'maxSize' | 'within' | 'width' | 'waterDepth', number>> & {
    evidence?: Readonly<Record<string, Partial<Record<'weight' | 'full' | 'none' | 'within', number>>>>;
}>>;
/** The rules with some of their numbers changed: what a game has in its settings. Throws at a name or a number there is not, so a slip does not go unseen */
export declare function adjustRules<T extends Rule>(rules: readonly T[], changes: RuleChanges): T[];
/** The `type` tags to read of a tile that is only a neighbour, for `getFeaturesOfTypes`: everything a `NeighbourKind` is made of */
export declare function getNeighbourTileTypes(): string[];
/** `map`: a tile of zoom 16 as a `VectorReader` gives it, with its nodes moved to Mercator meters, x to the north, y to the east */
export declare function getSurroundings(map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>): Surroundings;
/** How far a rule looks, in meters */
export declare function getReach(rule: Rule): number;
/** Which of the eight tiles around are needed, as [x, y] steps of the tile numbers; none when there is nothing to judge near that side */
export declare function getTilesToAsk(own: Surroundings, tileY: number, rules?: readonly Rule[]): [number, number][];
/** How high the land is around the lines of a tile, from `measureLand` */
export interface MeasuredLand {
    readonly heights: object;
}
/**
 * The heights the rules for lines go by; null where none does, or there is nothing to judge. Tiles agree as long as the heights are those of the land
 * itself, without what roads and houses change about it. `getHeights`: takes x (north) and z (east) in turn, in the coordinates of the tile,
 * also some way out of it; NaN for not known
 */
export declare function measureLand(own: Surroundings, tileY: number, rules: readonly Rule[], getHeights: (positions: Float64Array) => Promise<ArrayLike<number>>): Promise<MeasuredLand | null>;
export interface NeighbourTile {
    /** Steps of the tile numbers, as `getTilesToAsk` gives them */
    dx: number;
    dy: number;
    surroundings: Surroundings;
}
/**
 * The lines of a tile, cut where their type changes, with `descriptor.judged` on those a rule is about, and the width and `material`
 * that go with it. Lines no rule is about are the same objects as before, and so is the whole list if there is none.
 * A tile around that is missing is taken for empty land. Rules for ground are left out.
 * `choices`: the game's table; a line that is in it is left alone, as it says what that is made of.
 * `land`: of `measureLand`. Without it no land counts as flat.
 */
export declare function typeLines(map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>, tileY: number, around?: readonly NeighbourTile[], { rules, own, choices, land }?: {
    rules?: readonly Rule[];
    own?: Surroundings;
    choices?: GroundChoices;
    land?: MeasuredLand | null;
}): VectorPolyline[];
/**
 * Areas to add for ground the map says nothing about, one or more for each rule that finds some: `type: 'ground'` with a `material`, which
 * `createAreas` draws under all the map has, or land of a harbour for `layQuays` where the rule says `partOf: 'quay'`. Nothing in them is water
 * or on what the map draws. `isAllowed`: what only the game knows of a place, in units of the tile (x to the north, y to the east).
 * Call it with the map as it came, as `typeLines`.
 */
export declare function typeGround(map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>, tileY: number, around: readonly NeighbourTile[] | undefined, { rules, own, isAllowed }: {
    rules: readonly Rule[];
    own?: Surroundings;
    isAllowed?: (rule: string, x: number, y: number) => boolean;
}): VectorArea[];
