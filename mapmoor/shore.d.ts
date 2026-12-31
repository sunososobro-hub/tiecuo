// Types of what lies along the water. Places are map units in the tile, x to the north and z to the east; `scale` is how many of them
// make a meter. `map` is a tile with its nodes moved to such places, as in roads.d.ts. Tiles are of zoom 16.
import type {Coast, GetHeight, GetHeights, GroundPoint} from './earthworks.js';
import type {Box, FarGround} from './roads.js';
import type {VectorArea, VectorFeatureCollection} from './vector.js';

/** The game's number for each material in `textureIdBuffer`, 0 to 255. Its table of all materials will do; one that is missing throws */
export interface ShoreMaterialNumbers {
	water: number;
	/** Water whose U is the distance to the bank in meters */
	shore: number;
	concrete: number;
}

/** One area of the map with its holes */
export type ShoreOutline = {points: GroundPoint[]; isHole: boolean}[];

/** The map of the shore on one tile */
export interface ShoreOnTile {
	water: ShoreOutline[];
	basins: ShoreOutline[];
	/** All other land of harbours */
	ports: ShoreOutline[];
	/** Also among `ports`: for what a game puts on them */
	breakwaters?: ShoreOutline[];
}

export interface FlowLine {
	/** Pieces of one waterway of the map have the same */
	id: string;
	points: GroundPoint[];
	halfWidth: number;
}

/** The water of one tile */
export interface WaterOnTile {
	lines: FlowLine[];
	/** Outlines with their holes */
	areas: GroundPoint[][][];
}

/** Which way the water of a tile runs, and how steeply */
export interface WaterFlow {
	/** x and z downstream, 0 to 1 long, then the slope */
	getAt(x: number, z: number): [x: number, z: number, slope: number];
	/** For vertices (x, y, z each) four bytes: x and z downstream, root of the slope, nothing. 127 is 1 */
	getBuffer(position: ArrayLike<number>): Int8Array;
}

/** Lies on the ground: y is 0 and counts from there */
export interface ShoreGround extends FarGround {
	type: 'projected';
	/** Drawn in this order */
	zIndex: number;
	/** null for a piece without a corner */
	boundingBox: Box | null;
	/** Where the water runs, see `WaterFlow.getBuffer` */
	flowBuffer?: Int8Array;
	/** The same for a tile in the distance, only where it differs */
	far?: FarGround & {flowBuffer?: Int8Array};
}

/** Stands on the ground, as a fence does */
export interface QuayWalls extends FarGround {
	type: 'hugging';
	boundingBox: Box;
}

export interface QuayFitting {
	type: 'instance';
	instanceType: 'bollard' | 'tyreFender';
	x: number;
	y: number;
	z: number;
	scale: number;
	rotation: number;
}

/** What a shader and whoever reads the buffers has to know */
export interface ShoreMarks {
	/** Added to the height of the sea, which does not lie on the ground */
	seaLevel: number;
	/** Added to the V of a curb with a road beside it */
	stripe: number;
	/** Cells of the map of water along one side of the tile */
	waterCells: number;
}

export declare function getShoreMarks(): ShoreMarks;

/** Before `layQuays`, which takes the harbours out */
export declare function getShoreOnTile(map: Pick<VectorFeatureCollection, 'areas'>): ShoreOnTile;
export declare function moveShore(shore: ShoreOnTile, x: number, z: number): ShoreOnTile;
/** The areas with ground on the land of harbours in place of the harbours; the same list where there is none */
export declare function layQuays(options: {map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>; scale: number}): VectorArea[];
/** null where the tile has no sea. `around`: the eight tiles around, moved to where they lie. `getNatural`: the untouched land, in map units */
export declare function createTileCoast(options: {
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>;
	own: ShoreOnTile;
	around: ShoreOnTile[];
	getNatural: GetHeight;
	scale: number;
}): Coast | null;
/** null where no water of the tile runs. `loadAround`: as for the coast, asked for only when it matters. `getHeights`: in meters */
export declare function createWaterFlow(options: {
	own: WaterOnTile;
	loadAround: () => Promise<WaterOnTile[]>;
	getHeights: GetHeights;
	scale: number;
}): Promise<WaterFlow | null>;
/**
 * Streams, the banks of all water, and the middle of rivers; it asks for no heights. `flow`: null where all water stands still.
 * Ask for the features within `useEarthworks` where the land of the tile is changed
 */
export declare function createShoreGround(options: {
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>;
	flow?: WaterFlow | null;
	scale: number;
	materialNumbers: ShoreMaterialNumbers;
}): {getRequestedHeightPositions(): null; getFeatures(): ShoreGround[]};

/** null where the tile has no quay. `roads`: beside them the curb is marked, see `ShoreMarks.stripe` */
export declare function getQuayWalls(options: {
	coast: Coast;
	roads?: GroundPoint[][];
	scale: number;
	materialNumbers: Pick<ShoreMaterialNumbers, 'concrete'>;
}): QuayWalls | null;
/** Bollards on the quays, and tyres on their walls. `getHeights`: in meters. `isClear`: nothing is in the way of a bollard */
export declare function getQuayFittings(options: {
	coast: Coast;
	getHeights: GetHeights;
	isClear?: (at: GroundPoint) => boolean;
	scale: number;
}): Promise<QuayFitting[]>;

/** Lifts the water of the sea off the ground, in the buffers themselves: see `ShoreMarks.seaLevel`. Rivers and ponds stay */
export declare function levelSea(options: {
	projected: FarGround[];
	coast: Coast;
	materialNumbers: Pick<ShoreMaterialNumbers, 'water' | 'shore'>;
}): void;
/** Lets the water go on behind the walls of quays, in the buffers themselves. After `levelSea` and `getWaterMap` */
export declare function extendSeaToWalls(options: {
	projected: Pick<FarGround, 'positionBuffer' | 'uvBuffer' | 'textureIdBuffer'>[];
	coast: Coast;
	materialNumbers: Pick<ShoreMaterialNumbers, 'shore'>;
}): void;

/**
 * Where water is seen, one bit a cell; null where there is none. `projected`: all that lies on the ground of the tile, with the `zIndex`
 * it has from here. `isBelowWall`: where the water is deep right from its edge (`Coast.isBelowWall`), comes as a second map behind the first
 */
export declare function getWaterMap(options: {
	projected: (FarGround & {zIndex: number})[];
	isBelowWall?: ((x: number, z: number) => boolean) | null;
	materialNumbers: Pick<ShoreMaterialNumbers, 'water' | 'shore'>;
}): Uint8Array | null;
export declare function readWaterMap(map: Uint8Array, x: number, z: number): boolean;
/** Only for a map made with `isBelowWall` */
export declare function readWallWater(map: Uint8Array, x: number, z: number): boolean;
