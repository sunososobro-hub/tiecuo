// Types of what lies along the water. Places are map units in the tile, x to the north and z to the east; `scale` is how many of them
// make a meter. `map` is a tile with its nodes moved to such places, as in roads.d.ts. Tiles are of zoom 16.
import type {Coast, GetHeight, GetHeights, GroundPoint} from './earthworks.js';
import type {BarrierGapRules, Box, FarGround, GroundMaterialNumbers} from './roads.js';
import type {Rule} from './neighbours.js';
import type {VectorArea, VectorFeatureCollection, VectorPolyline} from './vector.js';

/** The game's number for each material in `textureIdBuffer`, 0 to 255. Its table of all materials will do; one that is missing throws */
export interface ShoreMaterialNumbers {
	water: number;
	/** Water whose U is the distance to the bank in meters */
	shore: number;
	concrete: number;
}

/** One area of the map with its holes */
export type ShoreOutline = {points: GroundPoint[]; isHole: boolean}[];

/** A breakwater the map has as a line or an area of its own, or a groyne: no wall is drawn for them */
export interface BarrierOnTile {
	kind: 'breakwater' | 'groyne';
	/** Meters, where the map has it */
	width?: number;
	line?: GroundPoint[];
	outline?: ShoreOutline;
}

/** A wall against the sea of the map (`wall=seawall`), as `createSeaWalls` takes it */
export interface SeaWallOnTile {
	/** Of the way of the map: its pieces on other tiles have the same */
	id: number;
	line: GroundPoint[];
	/** Meters, where the map has it */
	height?: number;
	/** The south-west corner of the tile it is from */
	corner: GroundPoint;
}

/** The map of the shore on one tile */
export interface ShoreOnTile {
	water: ShoreOutline[];
	basins: ShoreOutline[];
	/** All other land of harbours */
	ports: ShoreOutline[];
	/** Also among `ports`: for what a game puts on them */
	breakwaters?: ShoreOutline[];
	/** Not among the others, and only where there are some: see `stackArmour` */
	barriers?: BarrierOnTile[];
	/** Only where there are some: see `createSeaWalls` */
	seaWalls?: SeaWallOnTile[];
	/** Only when asked for: see `createRivers` */
	rivers?: RiverOnTile[];
}

/** A river or canal of the map (#214) */
export interface RiverOnTile {
	points: GroundPoint[];
	halfWidth: number;
	/** A canal counts inside of an outline of water only: elsewhere it is a channel of its own (`digDitches`) */
	needsArea?: boolean;
}

/** What stands or runs beside the water on one tile */
export interface RiverSides {
	ways: {points: GroundPoint[]; halfWidth: number}[];
	houses: GroundPoint[][];
}

/** Meters */
export interface RiverRules {
	/** From the lower bank down to the water, by how wide the water is: [width, drop], in between what lies between */
	drops: [width: number, drop: number][];
	/** The water is no higher than so far above the land in its middle: where the heights know the bed of a wide river it lies in that */
	overMiddle: number;
	/** What the next six are: `WaterLevelRules` */
	most: number;
	beside: number;
	step: number;
	level: number;
	reach: number;
	ease: number;
	/** Three ways to tell a river of the hills, which has `getStreamBeds`: all is done up to the first number, nothing from the second. The highest land over the lowest, `around` meters beyond its edge */
	relief: [from: number, to: number];
	around: number;
	/** Rise per meter from one bank to the other, and along the river over `along` meters to either side */
	tilt: [from: number, to: number];
	fall: [from: number, to: number];
	along: number;
	/** And what comes out is the mean of all of the river so near */
	even: number;
	/** A bank that is no wall is level with the bed up to the first, and as high as the land from the second, from the edge of the water */
	bank: [from: number, to: number];
	/** With a way or a house so near the bank is a wall */
	wallBesideWay: number;
	wallBesideHouse: number;
	/** Less wide ones lie on the land from some 300 m on */
	narrow: number;
	/** An outline is no wider than this to either side of the line in it */
	widest: number;
}

/** For `createTileCoast`; nothing in it is for a game */
export interface Rivers {
	readonly rules: RiverRules;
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

/** How high the water of canals stands (#214) */
export interface WaterLevels {
	/** At a place in the tile, in meters; null away from the water */
	getAt(x: number, z: number): number | null;
}

/** Meters */
export interface WaterLevelRules {
	/** From the lower bank down to the water: `depth` less `waterDepth` of the ditch */
	drop: number;
	/** So far below the lower bank at most */
	most: number;
	/** The bank is measured so far beyond the edge of the water */
	beside: number;
	/** A height every so many meters along */
	step: number;
	/** The water is no higher than anywhere upstream up to here; farther off that counts less and less, until `reach` */
	level: number;
	reach: number;
	/** Where one runs into another it comes down to that one by so much for each meter */
	ease: number;
	/** The water is no higher than so far above the land in its middle. null (the default): that is not asked */
	overMiddle: number | null;
}
export declare function getWaterLevelDefaults(): WaterLevelRules;
/**
 * Level from bank to bank, and never up the way it runs as far as the rules see. `lines`: those with such water of this tile and of the eight around it,
 * moved to where they lie (`FlowLine`, each piece as its tile has it): then two tiles find the same where they meet. `getHeights`: in meters, of the land
 * without what is built into it, which only its own tile knows. null where there is none on the tile or close by
 */
export declare function createWaterLevels(options: {
	lines: Pick<FlowLine, 'points' | 'halfWidth'>[];
	getHeights: GetHeights;
	scale: number;
	rules?: Partial<WaterLevelRules>;
}): Promise<WaterLevels | null>;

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
	/** The same for a tile in the distance, only where it differs */
	far?: FarGround;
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
	/** The V of a ditch, where other water has 0 to 1 */
	ditch: number;
	/** The V of the water at the bottom of a trench, see `digDitches` */
	trench: number;
	/** The V of the concrete of a trench is this, less a quarter of its depth below the land in meters */
	trenchWall: number;
	/** In the place of `trenchWall` where the sides and the bed are of earth (`look` of `DitchSizes`) */
	trenchEarth: number;
	/** Added to that depth in the mouth of a pipe at the end of a trench: to be drawn black */
	pipe: number;
	/** As `seaLevel`, for the water of a river (`levelRivers`): it has a height of its own and is drawn as any river */
	riverLevel: number;
	/** The same of a narrow one: it has to come down to the land where the squares of the ground are ten meters wide */
	narrowRiverLevel: number;
}

export declare function getShoreMarks(): ShoreMarks;

/** The features that `ShoreOnTile.barriers` is read from, by the names of the tiles: for `getFeaturesOfTypes` on the tiles around */
export declare function getBarrierTypes(): string[];
/** The same for `ShoreOnTile.seaWalls` */
export declare function getSeaWallTypes(): string[];
/** Before `layQuays`, which takes the harbours out. Without `polylines` there are no `seaWalls` */
export declare function getShoreOnTile(map: Pick<VectorFeatureCollection, 'areas' | 'seaBarriers'> & Partial<Pick<VectorFeatureCollection, 'polylines'>>, hasRivers?: boolean): ShoreOnTile;
export declare function moveShore(shore: ShoreOnTile, x: number, z: number): ShoreOnTile;
/** The areas with ground on the land of harbours in place of the harbours; the same list where there is none */
export declare function layQuays(options: {
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>;
	scale: number;
	/** What a breakwater without a surface tag is made of. Left out: `rock`; `quay`: concrete, one piece with the quay it touches (#87) */
	breakwater?: 'rock' | 'quay';
	/** The concrete on top of breakwaters stays a piece of its own, `isBreakwater`, with the material `breakwater_concrete` (#119) */
	keepBreakwaters?: boolean;
	/** Those of `getSurroundingRules` for scraps (`quayScrap`) are gone by, others are not looked at: what is bare between a quay and a road becomes a part of the quay (#152). Left out: it stays bare */
	rules?: readonly Rule[];
}): VectorArea[];
/** null where the tile has no sea. `around`: the eight tiles around, moved to where they lie. `getNatural`: the untouched land, in map units */
export declare function createTileCoast(options: {
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>;
	own: ShoreOnTile;
	around: ShoreOnTile[];
	getNatural: GetHeight;
	scale: number;
	/** From `createRivers`, of the same `own` and `around`: then there is a coast for them too, see `Coast.hasSea`. Left out: rivers lie on the land */
	rivers?: Rivers | null;
}): Coast | null;
export declare function getRiverDefaults(): RiverRules;
export declare function getRiverSides(options: {map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>; scale: number}): RiverSides;
/**
 * Rivers on flat land, lower than their banks, level from side to side and never up the way they run (#214). `own`, `around`: from `getShoreOnTile`
 * with `hasRivers`. `sides`: of this tile and the eight around it, and how far each is to be moved. `getHeights`: in meters, of the land without what is
 * built into it. null where there is none
 */
export declare function createRivers(options: {
	own: ShoreOnTile;
	around: ShoreOnTile[];
	sides: {sides: RiverSides; x: number; z: number}[];
	getHeights: GetHeights;
	scale: number;
	rules?: Partial<RiverRules>;
}): Promise<Rivers | null>;
/** Lifts their water off the ground, in the buffers themselves and in those for afar: see `ShoreMarks.riverLevel`. After `levelSea` */
export declare function levelRivers(options: {
	projected: (FarGround & {far?: FarGround})[];
	coast: Coast;
	materialNumbers: Pick<ShoreMaterialNumbers, 'water' | 'shore'>;
}): void;
/** Of concrete, where one runs beside a way or a house. Its V is that of a trench (`ShoreMarks.trenchWall`). null where there are none */
export declare function getRiverWalls(options: {coast: Coast; scale: number; materialNumbers: Pick<ShoreMaterialNumbers, 'concrete'>}): QuayWalls | null;
/** The tops of those walls as lines, `outset` meters (0.2) from the edge of the water: for `edges` of `createRoadBarriers` */
export declare function getRiverEdges(options: {coast: Coast; scale: number; outset?: number}): GroundPoint[][];
/** null where no water of the tile runs. `loadAround`: as for the coast, asked for only when it matters. `getHeights`: in meters */
export declare function createWaterFlow(options: {
	own: WaterOnTile;
	loadAround: () => Promise<WaterOnTile[]>;
	getHeights: GetHeights;
	scale: number;
	/** The fourth byte of `flowBuffer` says how narrow a brook is: 0 from 4 m to the bank on, near 127 for a rill. Left out: always 0 */
	tellsWidth?: boolean;
	/** Heights with the beds of the streams (`getStreamBeds`) in the land: how steep the water is goes by them on this tile. Left out: by `getHeights` */
	getBedHeights?: GetHeights | null;
}): Promise<WaterFlow | null>;
/**
 * Streams, the banks of all water, and the middle of rivers; it asks for no heights. `flow`: null where all water stands still.
 * Ask for the features within `useEarthworks` where the land of the tile is changed.
 * `coast`: of the same tile. Along the sea no concrete bank is laid on the land then, nor any where there is the wall of a quay: `levelSea`
 * hides the most of such a bank below the quay, and only scraps of it stayed on top (#152). Left out: as before
 */
export declare function createShoreGround(options: {
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>;
	flow?: WaterFlow | null;
	scale: number;
	materialNumbers: ShoreMaterialNumbers;
	coast?: Pick<Coast, 'getSea' | 'isAtWall'> | null;
	/**
	 * The way to the bank is right all over a narrow stream, with corners along its middle (tin-apocalypse#1508). Left out: the middle counts as
	 * 4 m deep, and between the corners beside it a brook comes out as a string of puddles
	 */
	exactBrooks?: boolean;
}): {getRequestedHeightPositions(): null; getFeatures(): ShoreGround[]};

/**
 * Open concrete ditches, one strip each: U is the distance to the inside of the wall in meters, below 0 on top of it. Leave these lines
 * out of `createShoreGround`, and their ground out of `levelSea`: it lies on the land all the way down
 */
export declare function createDitches(options: {
	lines: VectorPolyline[];
	flow?: WaterFlow | null;
	scale: number;
	materialNumbers: Pick<ShoreMaterialNumbers, 'shore'>;
}): {getRequestedHeightPositions(): null; getFeatures(): ShoreGround[]};
/** Of a trench, in meters */
export interface DitchSizes {
	/** From the land to the bed */
	depth: number;
	/** Of the water on the bed */
	waterDepth: number;
	/** How wide the rim on either side is, and how far it stands out of the land */
	rim: number;
	lip: number;
	/** Beside `others` so much land belongs to their bank: the trench ends before it, and what is left is for the flat strip */
	bank: number;
	/** How far the foot of a wall stands in from its top: 0 (the default) for one that is upright */
	batter: number;
	/** How big the mouth of the pipe at an end is, its radius. 0 for none */
	pipe: number;
	/** What the sides and the bed are made of: says which mark the V has, `trenchWall` or `trenchEarth` */
	look: 'concrete' | 'earth';
	/** The water stands as high as `levels` of `digDitches` says and the walls go down to it (#214). false (the default), or without `levels`: as deep below the land everywhere */
	hasLevel: boolean;
}

export interface DugDitches {
	/** The water at the bottom, below the land: its y is below 0. As a strip of `createDitches`, but with `ShoreMarks.trench` for V */
	ground: ShoreGround[];
	/** Walls, bed, rim, and at both ends a wall with the mouth of a pipe. In the distance there is nothing. null where no ditch lies on the tile */
	concrete: QuayWalls | null;
	/** Triangles (x, z of each corner) where the land must not be drawn, or it covers the trench. Their edge is hidden by the rim */
	opening: Float32Array;
	/** Meters from the land to the bed, one for each triangle of `opening` */
	depths: Float32Array;
	/**
	 * Only with `levels`: height of the bed at each corner of `opening`, in meters as `getGround` has the land. NaN where `hasLevel` is off: there it is
	 * `depths` below the land. Go by this and not by `depths`, which is the one in the middle of a triangle
	 */
	beds?: Float32Array;
	/** Takes the opening out of the ground that is drawn before a ditch; what is drawn later, as a road that crosses, stays. A new list */
	cutGround<T extends Omit<ShoreGround, 'boundingBox'> & {boundingBox: Box}>(projected: T[]): T[];
}

/**
 * The same ditches with a depth, for near by: a trench with mitred bends, all ditches that meet in one piece. The land keeps its height.
 * Use it with `createDitches`, whose strip covers the land in the distance, and hide that strip where the land has its opening and under the rim.
 * Call it within `useEarthworks` where the land of the tile is changed
 */
export declare function digDitches(options: {
	lines: VectorPolyline[];
	flow?: WaterFlow | null;
	scale: number;
	materialNumbers: Pick<ShoreMaterialNumbers, 'shore' | 'concrete'>;
	sizes?: Partial<DitchSizes>;
	/** Streams and rivers of the tile that are no ditches */
	others?: VectorPolyline[];
	/**
	 * Ditches of several kinds (#171): a row of sizes for each `type` of `descriptor.judged`, on top of `sizes`. Lines of a type that has no row are
	 * left out. The narrower end at the deeper. Left out: all are alike
	 */
	profiles?: Readonly<Record<string, Partial<DitchSizes>>> | null;
	/**
	 * Ways that lie on the ground (#171): a ditch goes on below them and is not open there, with a wall and a rim on either side as at a culvert, and
	 * one that runs half under a way is narrower. Left out: the ditch goes on, and its rim comes out of the road
	 */
	covers?: VectorPolyline[];
	/** How high the water stands in the kinds of ditches that have `hasLevel`, see `createWaterLevels` */
	levels?: Pick<WaterLevels, 'getAt'> | null;
	/** Needed with `levels`: height of the land as it is drawn, in meters */
	getGround?: ((x: number, z: number) => number) | null;
}): DugDitches;

/** Meters, if nothing else is said */
export interface RoadBarrierRules {
	/** A way needs one where the edge of its roadway is no further from the drop */
	beside: number;
	/** From the edge of the drop out to the middle of the wall */
	outset: number;
	wallHeight: number;
	wallWidth: number;
	/** Railings on top of it, so high, where the drop is at least `railFrom` wide. 0 for none */
	railHeight: number;
	railFrom: number;
	railMaterial: 'metal' | 'chainLink' | 'wood' | 'concrete';
	/** A shorter piece is not built, and a shorter gap between two is closed */
	leastPiece: number;
	/** So much land belongs to the edge of the drop: no nearer to a way than this does it begin (`rim` of `digDitches`) */
	rim: number;
	/** How walls are cut open where a way goes through */
	gaps?: Partial<BarrierGapRules>;
}
/** A drop, or water, along a line: `width` meters across, in its descriptor */
export interface RoadBarriers {
	/** Walls and fences, cut open already: to be drawn with the lines of the map (`createMapObjects`) */
	lines: VectorPolyline[];
	/** Of those walls, as the faces of `createSeaWalls`: x, z, x, z and the height at both ends, map units. With the railings on top */
	faces: Float32Array;
}
/**
 * Low walls, and railings on them, between a road and a drop beside it (#171): a channel, or whatever has such a line. Only where a road runs along.
 * `covers`: as of `digDitches`. Where a road goes over, the walls stand on both sides of it, as on a bridge
 */
export declare function createRoadBarriers(options: {
	drops: VectorPolyline[];
	map: {polylines: VectorPolyline[]; bridges?: VectorPolyline[]};
	covers?: VectorPolyline[];
	scale: number;
	rules?: Partial<RoadBarrierRules>;
	/** Of drops that are no lines, as `getRiverEdges` gives them: where the wall itself goes. They count as wide (#214) */
	edges?: GroundPoint[][];
}): RoadBarriers;
/** What `createDitches` made */
export declare function isDitchGround(options: {
	ground: Pick<FarGround, 'uvBuffer' | 'textureIdBuffer'>;
	materialNumbers: Pick<ShoreMaterialNumbers, 'shore'>;
}): boolean;

/** null where the tile has no quay. `roads`: beside them the curb is marked, see `ShoreMarks.stripe` */
export declare function getQuayWalls(options: {
	coast: Coast;
	roads?: GroundPoint[][];
	scale: number;
	materialNumbers: Pick<ShoreMaterialNumbers, 'concrete'> & Pick<GroundMaterialNumbers, 'quay_concrete'>;
}): QuayWalls | null;

/** Meters. The defaults are a start, not measured; a game may give its own */
export interface SeaWallSizes {
	/** Where the map says no height: of a wall that faces the open sea (4), and of any other, low enough to look over (1.3) */
	high: number;
	low: number;
	/** Across the top (0.8) */
	top: number;
	/** So much wider to each side for every meter down (0.15) */
	batter: number;
	/** From the edge of a way to the wall, where the way goes through (0.6) */
	room: number;
}

/** When a wall faces the open sea: from a place on it one looks out to both sides. Meters, and degrees */
export interface SeaWallFacing {
	/** At most so much land lies between the wall and the water (50) */
	foreshore: number;
	/** The sea begins no farther away than this, with the water of a harbour in between (100) */
	reach: number;
	/** And goes on so far with nothing in the way (250). `reach`, this and `along` together have to stay below 500 */
	open: number;
	/** Directions to look in, from straight across, and in how many of them the sea has to be seen (2) */
	fan: number[];
	least: number;
	/** Breakwaters that are only lines in the map are in the way from here on (30) */
	ownBarrier: number;
	/** Places so far to both sides along the wall count together (30) */
	along: number;
}

/**
 * Where a wall goes on that the map does not have: its line ends at the water's edge on a narrow mole between the sea and a harbour, and the
 * mole goes on. Along the side of the sea, to the head of the mole or to what stands there. Meters
 */
export interface SeaWallExtension {
	/** So near to the water's edge the wall of the map ends (6) */
	touch: number;
	/** How wide the mole is, at least and at most (8, 50), and for how long it may be wider (25) */
	mole: [number, number];
	wider: number;
	/** Shorter ones are not built (15), and one that would be longer is not either (300) */
	shortest: number;
	longest: number;
}

export interface SeaWalls {
	/** For the list of what stands on the ground, as `getQuayWalls` */
	walls: QuayWalls;
	/**
	 * What is in the way, from above: the foot of the walls as lines, six numbers each: x, z, x, z, and how high the wall is at both ends
	 * above the ground. Map units
	 */
	faces: Float32Array;
}

/**
 * The walls against the sea (`wall=seawall`), wider at the foot, with a gap where a way goes through; null where the tile has none. Give
 * `createMapObjects` the option `hasSeaWalls` along with it, or they are drawn twice. `map`: the ways on the ground, not those on a
 * bridge. `own`, `around` and `coast` as for `createTileCoast`; without a coast all are low
 */
export declare function createSeaWalls(options: {
	map: Pick<VectorFeatureCollection, 'polylines'>;
	own: ShoreOnTile;
	around: ShoreOnTile[];
	coast: Coast | null;
	scale: number;
	materialNumbers: Pick<GroundMaterialNumbers, 'concrete_wall' | 'sea_wall'>;
	sizes?: Partial<SeaWallSizes>;
	facing?: Partial<SeaWallFacing>;
	/** Off unless it is asked for: nobody drew these walls. `true` for the numbers of `SeaWallExtension` as they are */
	extend?: boolean | Partial<SeaWallExtension>;
}): SeaWalls | null;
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

export type ArmourPoint = [number, number];
/** The outlines of one area; holes are rings too, inside is where an odd number of them is around */
export type ArmourShape = ArmourPoint[][];

export interface ArmourRules {
	/** Meters between the cells of the grid, about the width of a tetrapod */
	spacing: number;
	/** How far a piece may lie from the middle of its cell, a share of `spacing` */
	jitter: number;
	/** The heap reaches so far out from the foot of the wall. Meters */
	band: number;
	/** Height of the top of the breakwater, and how far below it the heap ends there. Meters above the sea */
	top: number;
	below: number;
	/** Height of the heap at the outer end of `band`: under the water */
	bed: number;
	/** The pieces are so much smaller or bigger than the models */
	tetrapodSize: [number, number];
	rockSize: [number, number];
	/** Height of the models at their size 1. Meters */
	tetrapodHeight: number;
	rockHeight: number;
	/** The share of pieces that are rocks */
	rockShare: number;
	/** With a basin this near, the side of the harbour is where the basin is. Meters */
	basinNear: number;
	/** No piece this near to a basin: the inside of the harbour and its mouth stay clear. Meters */
	basinClear: number;
	/** Straight out from the wall there is open water this far, or it is not the side of the sea. Meters */
	openReach: number;
	openStep: number;
	/** A breakwater with no basin drawn near: the sea side is where every way out in `fan` stays on open water for
	 * `openFar` meters; the side where one of them soon meets land or another breakwater is the inside. Open on both
	 * sides, both are armoured. `fan`: degrees from straight out */
	openFar: number;
	openFarStep: number;
	fan: number[];
	/** Places of the water are asked on a grid of this many meters: the same answer for what lies so near */
	probeGrid: number;
}

/** A breakwater or groyne with no wall drawn: a line along its middle with its width, or its outline. The
 * heap covers it whole, and the side of the sea beside it */
export interface ArmourMound {
	line?: ArmourPoint[];
	/** Half the width of the line. Units */
	halfWidth?: number;
	shape?: ArmourShape;
	/** A groyne: both sides are the side of the sea */
	bothSides?: boolean;
}

export interface ArmourInput {
	breakwaters: ArmourShape[];
	/** Breakwaters and groynes the map has as lines, or as areas of their own: no wall stands there */
	mounds?: ArmourMound[];
	basins: ArmourShape[];
	/** Where the water is, as the map has it */
	isWater: (x: number, z: number) => boolean;
	/** Where nothing else is in the way: roads, paths, stairs */
	isClear?: (x: number, z: number) => boolean;
	/** Only pieces in [from, to) are wanted */
	from: ArmourPoint;
	to: ArmourPoint;
	/** Where the origin of these positions is in the world, so that the grid stays put from tile to tile */
	origin: ArmourPoint;
	/** Units to a meter of the positions */
	unit: number;
	/** The step of the grid in units: the same on all tiles, also where `unit` differs a little */
	grid: number;
}

export interface ArmourPiece {
	kind: 'tetrapod' | 'rock';
	x: number;
	z: number;
	/** Of the bottom of the model. Meters */
	y: number;
	rotation: number;
	scale: number;
}

/**
 * Where the armour of breakwaters lies: tetrapods against the side of the open sea, with a rock here and there. Which models, how many and
 * how big is in `rules`. The same place gives the same heap every time, and tiles share a heap without gaps or anything twice
 */
export declare function stackArmour(input: ArmourInput, rules: ArmourRules): ArmourPiece[];

/** One piece: its middle and how far it reaches around it, in map units */
export interface ArmourFootprint {
	x: number;
	z: number;
	radius: number;
}

/**
 * Marks the water where pieces lie as water below a wall, in the map itself; land stays as it is. How many cells were not marked before
 * @param map of `getWaterMap`, made with `isBelowWall`: any other is left as it is
 * @param tileSize the side of the tile, in map units
 */
export declare function stampArmour(map: Uint8Array | null, pieces: ArmourFootprint[], tileSize: number): number;
