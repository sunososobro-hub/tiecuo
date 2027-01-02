// Types of the edges of motorways. Places are map units, x to the north and z to the east; `scale` is how many of them make a meter. The rules
// are in meters. As the bridges, they are found in two steps: each tile says which motorways lie in it and how much room there is beside them
// (`getMotorways`), and whoever has the tiles around says where the edges are (`getMotorwayEdges`).
//
// `map` is a tile with its nodes moved to places in it, as in roads.d.ts. In it `y` is what is z here.
import type {BridgeSegment} from './bridges.js';
import type {VectorFeatureCollection, VectorPolyline} from './vector.js';

export interface MotorwayRules {
	/** OSM highway values of the carriageways (motorway) and of their ramps (motorway_link) */
	main?: readonly string[];
	links?: readonly string[];
	/** Traffic on the left: the shoulders and the middle change sides. Default false */
	drivesLeft?: boolean;
	/** A lane as the map draws it, 3. What a road is wider than its lanes is shoulder already */
	laneWidth?: number;
	/** Shoulders at the outer edge, 3, and at the inner edge, 1, where there is room */
	outerShoulder?: number;
	innerShoulder?: number;
	/** From the edge of the pavement to the middle of the barrier, 0.3 */
	barrierOut?: number;
	/** Kept free from the edge of the pavement to a house or another road, 0.6: the barrier stands in it */
	room?: number;
	/** Two carriageways whose pavements are no further apart than this have one barrier between them: of opposite ways, 6, of the same way, 1.5 */
	oneMedian?: number;
	oneBetween?: number;
	/** The same of two decks, whichever way they go, 1.5: they are made wider until they meet below it, for nothing stands between two bridges */
	oneOnBridge?: number;
	/** The inner edge belongs to the middle of the motorway while the other way is no further off than this, 30 */
	medianReach?: number;
	/** Where a ramp leaves or joins, the barriers end where the roadways are this near to each other, 3 */
	nose?: number;
	/** Two roadways further apart in height than this, 3, have nothing to do with each other */
	level?: number;
	/** The pavement gets wider or narrower by no more than one meter in so many, 10 */
	taper?: number;
	/** Shorter pieces of barrier are left out, 4 */
	leastPiece?: number;
	/** Between two points of a line, at most, 4 */
	step?: number;
	/** Where the map road gets wider or narrower, begin the shoulders at the narrower width, so that no ground shows between, and pave what is left between two roadways of one way that run into each other. Default false */
	fillNarrowing?: boolean;
}

/** The motorways of one tile, and the corner (south-west) it lies at */
export interface MotorwayTile {
	x: number;
	z: number;
	/** For `getMotorwayEdges`. Several lists one after the other are a list again */
	pieces: Float32Array;
}

/** x, height of the road, z */
export type EdgePoint = [number, number, number];

/** One barrier in the direction of the traffic of the road it was found from */
export interface Barrier {
	/** In the middle of a motorway on the ground, at an outer edge on the ground, or on a bridge, whichever side */
	kind: 'median' | 'outer' | 'bridge';
	/** On a bridge too: between the two ways of a motorway */
	isMedian: boolean;
	/** There is a roadway on both sides of it: it stands for both */
	isShared: boolean;
	/** Which side of it the traffic is on, along its points: 1 on the right, -1 on the left */
	traffic: 1 | -1;
	/** Where it stands. The height is that of the road beside it */
	points: EdgePoint[];
}

/** The pavement beside the roadway on one side of a carriageway. The three lines have as many points, those of the same number lie across the road */
export interface Shoulder {
	kind: 'outer' | 'inner';
	isBridge: boolean;
	/** Which side of the roadway it is on, in the direction of its points: 1 right, -1 left */
	side: 1 | -1;
	/** Where the road ends as the map has it: further in than `line` only where the road gets wider or narrower */
	road: EdgePoint[];
	/** The middle of the white line */
	line: EdgePoint[];
	/** The edge of the pavement. On a bridge the barrier stands on it, `barrierOut` further in */
	edge: EdgePoint[];
}

export interface MotorwayEdges {
	barriers: Barrier[];
	shoulders: Shoulder[];
	/** The decks as they were given, those of motorways with `shoulderLeft` and `shoulderRight`: for `createDeckIndex` */
	decks: BridgeSegment[];
}

export interface MotorwayEdgesOptions {
	tiles: MotorwayTile[];
	/** Null where the height is not known yet: nothing is said of that place */
	getGround(x: number, z: number): number | null;
	/** The decks of the roads, as high as they are drawn (`buildBridgeDecks` with `motorways` in its rules) */
	decks?: BridgeSegment[];
	scale: number;
	rules?: MotorwayRules;
}

/** All of the rules, with the usual value of those that are not given */
export declare function getMotorwayRules(rules?: MotorwayRules): Required<MotorwayRules>;
/**
 * @param options `size`: of the tile, in map units. `isRaised`: that of `getRoadBridges`, as short bridges stay on the ground; without it
 * whatever the map calls a bridge is one. Ask before anything else changes the map
 */
export declare function getMotorways(options: {
	map: Pick<VectorFeatureCollection, 'bridges' | 'polylines' | 'areas'>; size: number; scale: number; rules?: MotorwayRules;
	isRaised?: (line: VectorPolyline) => boolean;
}): {pieces: Float32Array};
/** Barriers, shoulders and wider decks of all the tiles together. They end where a tile is missing, and the order of the tiles does not matter */
export declare function getMotorwayEdges(options: MotorwayEdgesOptions): MotorwayEdges;
/** The same a little at a time */
export declare function getMotorwayEdgesInSteps(options: MotorwayEdgesOptions): Generator<void, MotorwayEdges>;
