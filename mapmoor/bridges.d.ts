// Types of the bridges. Places are map units, x to the north and z to the east; `scale` is how many of them make a meter. The rules are
// in meters. A bridge is found in two steps: each tile says which pieces of bridges lie in it (`getRoadBridges`, `getFootbridges`), and
// whoever has the tiles around puts the pieces together (`buildBridgeDecks`): a bridge runs over many tiles.
//
// `map` is a tile with its nodes moved to places in it, as in roads.d.ts. In it `y` is what is z here.
import type {GroundMaterialNumbers} from './roads.js';
import type {VectorArea, VectorFeatureCollection, VectorPolyline} from './vector.js';

export interface BridgeRules {
	/** Meters a deck of OSM layer 1 rises above its two ends, and each layer more adds */
	clearance: number;
	perLayer: number;
	/** Rise per meter of the ramps */
	slope: number;
	/** Meters: what is shorter in all, with the bridges it hangs together with, is a culvert and stays flat */
	minLength: number;
	/**
	 * OSM ids of ways, roads and paths, whose decks the game brings itself (`own` of `buildBridgeDecks`), as those of a landmark. They are up
	 * whatever the map says, a ramp it has on the ground too, and have no piece. Give them to the rules of both kinds of bridges
	 */
	own?: readonly number[];
	/**
	 * OSM ids of bridges for people that do not go as high as the road beside them, but from one end to the other by themselves, as one that
	 * comes down from a deck of the game's own beside a ramp. Give them to the rules of both kinds of bridges
	 */
	apart?: readonly number[];
	/**
	 * Lays the decks of motorways smooth (docs/motorways.md): give the same to `getRoadBridges` and `buildBridgeDecks`, `{}` will do. Left out:
	 * they go up and down with the map and the ground, as all others do
	 */
	motorways?: MotorwayDeckRules;
}

/** All in meters, and all with a usual value */
export interface MotorwayDeckRules {
	/** OSM highway values of the carriageways (motorway) and of their ramps (motorway_link) */
	main?: readonly string[];
	links?: readonly string[];
	/** The roundest a deck may bend up or down, 400: radius of the curve its slope changes along */
	minRadius?: number;
	/** The same where the ground below leaves no room for that, 120: never less than this */
	leastRadius?: number;
	/** Rise per meter at most, 0.06, where the heights to go over and the ends allow it */
	steepest?: number;
	/** Bumps shorter than about six times this, 70, are levelled out */
	reach?: number;
	/** Carriageways whose edges are no further apart than this, 14, are equally high */
	sideBySide?: number;
	/** Of two decks that are one surface the lesser lies this much lower, 0.02, so that neither shows through the other */
	under?: number;
	/**
	 * Decks go as high as the ground along them wants it, and not by the straight way between the two ends of a bridge, which may be kilometres
	 * apart (#201): hills and valleys shorter than about six times this many meters are levelled out, 150 is good. How high a deck is then hangs
	 * on what is a few hundred meters around it, and no more on how many tiles are there. Ends, ramps and junctions stay as they are, and of two
	 * that cross one is `perLayer` above the other. Left out: by the straight way
	 */
	follow?: number;
	/** Only with `follow`, 70: how far the ground may be below a deck at most, where there is a way down into the valley that is not too steep */
	highest?: number;
	/** Places this far beside the roadway are below the deck too (`isBelow`), 3: its shoulder */
	shoulder?: number;
}

/** What people walk and cycle over. `clearance` is that of a boardwalk */
export interface FootbridgeRules extends BridgeRules {
	/** Meters over the ends, where a road or a railway goes below, or a river */
	overRoad: number;
	overWater: number;
	/** Rise per meter of the ramps of a bridge over a road, at most */
	steepest: number;
	/** Meters: no narrower than this */
	minWidth: number;
	/** Meters between the places a deck is bent at */
	step: number;
}

/** What lies on the deck of a road, in the direction of its line */
export interface DeckPaint {
	/** Map units: how much sidewalk there is beside the roadway, on its left and its right */
	walkLeft: number;
	walkRight: number;
	/** U of the road at its right and its left edge, which also says what lanes it has: as the roads on the ground */
	minU: number;
	maxU: number;
	/** The game's number for it, from `materialNumbers` */
	material: number;
}

/** A straight stretch of deck from a to b */
export interface BridgeSegment {
	ax: number; ay: number; az: number;
	bx: number; by: number; bz: number;
	/** Half of the width; of a road without its sidewalks */
	half: number;
	/** Map units above the straight way between the ends, at a and b; of a motorway with `follow` above the ground */
	riseA: number;
	riseB: number;
	/** Height of the ground below a and b */
	groundA: number;
	groundB: number;
	/** What it is: the flags of `getBridgeMarks` */
	flags: number;
	/** Null on a footbridge */
	paint?: DeckPaint | null;
	/** The way to its edge at a and b, one side, where it does not go straight across: at the bends */
	sideA?: [number, number];
	sideB?: [number, number];
	/** It ends straight across at a and b. Without this its round ends reach half a width farther, a step where a steep ramp bends */
	square?: boolean;
	/** Of a motorway, from `getMotorwayEdges`: how much pavement there is beside the roadway at a and at b. As high as the roadway */
	shoulderRight?: [number, number];
	shoulderLeft?: [number, number];
}

/** One bridge that hangs from cables, from bank to bank */
export interface HungDeck {
	/** x, height and z of each bend */
	points: [number, number, number][];
	half: number;
}

/** The pieces of bridges in one tile, and the corner (south-west) it lies at */
export interface BridgeTile {
	x: number;
	z: number;
	/** For `buildBridgeDecks`. Several lists one after the other are a list again */
	pieces: Float32Array;
}

/** The bridges of a tile. Ask before anything else changes the map */
export interface Footbridges {
	pieces: Float32Array;
	/** It is up on a bridge: not painted on the ground or the water below */
	isRaised(line: VectorPolyline): boolean;
	/** A paved area that is only the outline of a bridge */
	isOutline(area: VectorArea): boolean;
}
export interface RoadBridges extends Footbridges {
	/** The lines that are painted on the ground: the raised ones only at the ends where others go on */
	toGround<Line extends VectorPolyline>(lines: Line[]): Line[];
	/** Is this place below a deck */
	isBelow(at: {x: number; y: number}): boolean;
}

export interface BuildDecksOptions {
	tiles: BridgeTile[];
	/** Null where the height is not known yet: that bridge waits */
	getGround(x: number, z: number): number | null;
	rules: BridgeRules;
	scale: number;
	/** Whether the tile over this place is here: a deck that is cut there and does not go on in it comes down at its edge. Left out: none is */
	isLoaded?: (x: number, z: number) => boolean;
	/** The footbridges instead of the roads, by these rules */
	foot?: FootbridgeRules | null;
	/**
	 * Decks the game brings itself. They come with the others; paths beside them go as high, and a bridge of the map that ends at one goes on
	 * from there as high. With `foot` they do not come, and a footbridge that ends at one comes straight down from it
	 */
	own?: BridgeSegment[];
}

/** Finds the decks over a place */
export interface DeckIndex {
	readonly segments: BridgeSegment[];
	/** Heights of the decks above and below this place, sidewalks a kerb higher. `margin`: this much of the edge does not count */
	getHeights(x: number, z: number, but?: BridgeSegment | null, margin?: number): number[];
	/**
	 * Height of the deck a road has here that goes this way; of one that crosses it above or below nothing is said, null where there is none
	 * @param heading radians from z (east) to x (north), either way along the road
	 */
	getAlong(x: number, z: number, heading: number): number | null;
	/**
	 * The deck nearest to this place, none further from its edge than `reach`: its height, how far away its edge is (less than 0 on it), and
	 * the way from its middle to here. `last`: of two decks the one that is as high as this
	 */
	getNearest(x: number, z: number, reach: number, last?: number | null): {top: number; gap: number; outX: number; outZ: number} | null;
	/** Is there another deck here, less than `near` above or below this height */
	isCovered(x: number, z: number, but: BridgeSegment, margin: number, height: number, near: number): boolean;
}

export interface BridgeMarks {
	/** Meters a sidewalk is over the roadway */
	kerbHeight: number;
	/** Flags of a segment. `beside`: a path that goes as high as the road next to it. `hung`: see `getHungDecks` */
	foot: number;
	wood: number;
	overRoad: number;
	overWater: number;
	landStart: number;
	landEnd: number;
	beside: number;
	hung: number;
	/** Only with `motorways` of the rules: a carriageway of a motorway, a ramp of one */
	motorway: number;
	motorwayLink: number;
}

/**
 * `size`: of the tile, in map units. Two tiles that share a bridge have to be asked with the same. `markMotorways`: see `createMapObjects`,
 * for the U in the paint of the decks
 */
export declare function getRoadBridges(options: {
	map: Pick<VectorFeatureCollection, 'bridges' | 'polylines' | 'areas'>; size: number; scale: number; rules: BridgeRules;
	materialNumbers: Pick<GroundMaterialNumbers, 'asphalt_road' | 'asphalt_unmarked_road' | 'concrete_road' | 'concrete_unmarked_road'>;
	markMotorways?: boolean;
}): RoadBridges;
/** Stairs and what runs along a bridge for cars are none of these */
export declare function getFootbridges(options: {
	map: Pick<VectorFeatureCollection, 'bridges' | 'polylines' | 'areas'>; size: number; scale: number; rules: FootbridgeRules;
}): Footbridges;
/** What a deck of the game's own has painted on it: so many lanes, as the roads on the ground have them. The sidewalks are in map units */
export declare function getLanePaint(options: {
	lanesForward: number; lanesBackward: number; hasCenterLine?: boolean; walkLeft?: number; walkRight?: number; material: number;
}): DeckPaint;
/** Is there an area of water here */
export declare function isInWater(at: {x: number; y: number}, areas: VectorArea[]): boolean;

/**
 * The decks of all the pieces together. A deck leaves the ground at the ends of the bridge, runs level with them and rises between.
 * An end at the edge of a tile whose neighbour is not here is no end
 */
export declare function buildBridgeDecks(options: BuildDecksOptions): BridgeSegment[];
/** The same a little at a time, about a millisecond: a city has 150 km of decks */
export declare function buildBridgeDecksInSteps(options: BuildDecksOptions): Generator<void, BridgeSegment[]>;
/** Places just over the edge of the tile where a bridge goes on that is cut there: it waits for the tiles they are on */
export declare function getBridgePlacesBeyond(tile: BridgeTile, scale: number): [number, number][];
export declare function createDeckIndex(options?: {segments?: BridgeSegment[]; scale?: number}): DeckIndex;

/** How wide the sidewalk of a deck is: `right` is over 0 on the right of its direction */
export declare function getDeckWalk(segment: BridgeSegment, right: number): number;
/** From the middle of the deck to its edge on the right (1) or the left (-1), at a and at b. `more`: that much further out */
export declare function getDeckEdge(segment: BridgeSegment, side: number, more?: number): [number, number][];
/** As `getDeckEdge`, out to the edge of its sidewalk or its shoulder */
export declare function getDeckOuterEdge(segment: BridgeSegment, side: number, more?: number): [number, number][];
/**
 * The stretches of one side of a deck (1 or -1) that get a parapet, each as shares of the way from a to b. None where another deck joins
 * or forks off. `index`: one of `createDeckIndex`
 */
export declare function getParapetSpans(index: DeckIndex, segment: BridgeSegment, side: number, scale: number): [number, number][];
/** Which share of a stretch of deck has a railing: where one would fall more than `least` */
export declare function getRailSpan(dropA: number, dropB: number, least: number): [number, number] | null;
/**
 * The bridges the map calls suspension bridges, each put together again from its segments. `low`: an end this little above the ground is a
 * bank. One that is higher, with no other footbridge to go on to, is cut there because the next tile is not here: nothing is said of it yet
 */
export declare function getHungDecks(segments: BridgeSegment[], low: number): HungDeck[];
export declare function getBridgeMarks(): BridgeMarks;
