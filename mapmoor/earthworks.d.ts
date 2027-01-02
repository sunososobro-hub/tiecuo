// Types of what is built into the land. Lengths are Mercator meters, x to the north and z to the east as in a tile, if nothing else is said.

export type GetHeight = (x: number, z: number) => number;
/** x, z pairs in the tile in, a height for each pair out */
export type GetHeights = (positions: Float64Array) => Promise<Float64Array>;
export type GroundPoint = [x: number, z: number];
/** Closed outlines, holes too */
export type Rings = GroundPoint[][];

/** The grids the ground is drawn on near the camera, all inside each other: one corner every cell, and cells cut into squares */
export interface GroundGrid {
	/** Cells along one side of a tile */
	tileCells: number;
	cellSize: number;
	/** Squares along one side of a cell, finest grid first */
	levelSquares: number[];
	/** Where the corners of a level start in a block, and how many there are in all */
	levelOffsets: number[];
	blockCorners: number;
	/** Cells along one side of `EarthworksBuffers.index` */
	indexSide: number;
	/** The bank ends this far from the edge of a road */
	reach: number;
	/** Numbers in `WallBuffers.walls` for one Mercator meter */
	wallUnit: number;
	/** Height of a quay above the sea, and depth of the ground below the water. Meters */
	quayTop: number;
	bedDepth: number;
	/** The share of made ground a changed shore has */
	coastShare: number;
}

export interface WallBuffers {
	/** As `EarthworksBuffers.index`, for the cells with the wall of a quay in them */
	wallIndex: Int16Array;
	/** For each corner how far the ground is drawn aside to the wall, x and z, and how far down, in `wallUnit` */
	walls: Int16Array;
}

export interface EarthworksBuffers extends Partial<WallBuffers> {
	/** For each cell from one before the tile to one behind it: which block it is, or -1. x runs fastest */
	index: Int16Array;
	/** Meters up or down, and how much of the land is made ground (0..1): `blockCorners` pairs for each block */
	blocks: Float32Array;
}

/** A line that something runs along at a height of its own; the land is brought to it */
export interface Strip {
	/** share: 0 leaves the land as it is, 1 gives it the height */
	points: {x: number; z: number; height: number; share: number; /** Where it is not as wide as the whole strip */ halfWidth?: number}[];
	halfWidth: number;
}
/** What may look right at other numbers, see `getStreamBeds` and docs/ground.md. Meters */
export interface StreamBedRules {
	/** The water lies so far below the land in its middle. 0.6 */
	depth: number;
	/** 0: as high as the land in the middle of the stream, filled up towards the valley. 1: as low as the land at its lower bank, all of it cut. 0.5 */
	toLowerBank: number;
	/** Land that falls less than the first, across or along the stream, is left alone; from the second on the bed is made. Rise per meter. 0.04, 0.1 */
	slopes: [from: number, to: number];
	/** The bed is not further than this from the land. 9 */
	maxChange: number;
	/** Where the land along a stream goes up and down: 0 fills the hollows, 1 cuts through what is in the way. 0.7 */
	cut: number;
	/** Half the width of a river that is left alone: from the first on less and less is made of its bed, none from the second. 22, 30 */
	wide: [from: number, to: number];
}
/** Beds of streams, and the roads they may not touch */
export interface StreamBeds {
	strips: Strip[];
	roads: RoadLine[];
}

/** The middle of a road as the map has it */
export interface RoadLine {
	points: GroundPoint[];
	halfWidth: number;
}

/** Built on, wet or tilled land, which stays as it is */
export interface CalmLand {
	areas: GroundPoint[][][];
	lines: {points: GroundPoint[]; halfWidth: number}[];
}
export type GetBump = (x: number, z: number, edge: number, from: number, to: number, square: number) => number;

export interface CoastSource {
	/** Outlines of all water without what is built over it, with that of the tiles around */
	water: Rings;
	basins: Rings;
	/** Ports, breakwaters */
	ports: Rings;
	/** Piers, and roads that cross the water: they stand on walls */
	decks: Rings;
	/** Of the untouched land */
	getNatural: GetHeight;
	/** Mercator meters in a meter */
	scale: number;
	/** Rivers that stand lower than their banks (#214): `createTileCoast` fills it in from `createRivers`. Left out: only the sea has a height of its own */
	rivers?: RiverLand | null;
}
export interface RiverLand {
	getAt(x: number, z: number): {height: number; share: number; isNarrow: boolean; isIn: boolean} | null;
	isWall(x: number, z: number): boolean;
	still: Set<GroundPoint[]>;
	bank: [from: number, to: number];
}
export interface CoastEdge {a: GroundPoint; b: GroundPoint; isQuay: boolean; isStill?: boolean}
export interface CoastCorner {
	/** What to add to the height of the untouched land */
	change: number;
	isSea: boolean;
	/** From here to the wall, for the corners on both sides of it */
	toWall: GroundPoint;
	/** Out on the water beside a wall the ground is so much lower than `change` says */
	drop: number;
	/** Made by a river and not by the sea */
	isRiver?: boolean;
}

/** How the land of a tile meets the sea */
export interface Coast {
	/** 0 to 1: how much of the sea there is in the water at a place, or beside it */
	getSea(x: number, z: number): number;
	/** Height of the water, where `getSea` is above 0 */
	getSurface(x: number, z: number, sea?: number): number;
	isWater(x: number, z: number): boolean;
	/** In the water of a harbour as the map draws it */
	isInBasin(x: number, z: number): boolean;
	/** The water's edge, in pieces of ten meters at most around the tile and in longer ones far away */
	getEdges(): readonly CoastEdge[];
	getQuayEdges(): CoastEdge[];
	hasCell(cellX: number, cellZ: number): boolean;
	getLevel(cellX: number, cellZ: number, level: number): CoastCorner[];
	isAtWall(x: number, z: number): boolean;
	isBelowWall(x: number, z: number): boolean;
	/** The land with its shore, before roads are cut into it */
	getHeight(x: number, z: number): number;
	/** 0 to 1: how much of a quay, or of the slope behind it, there is */
	getQuay(x: number, z: number): number;
	/** Whether there is any sea on the tile, and any river with a height of its own (#214): a coast is there for either */
	readonly hasSea: boolean;
	readonly hasRivers: boolean;
	/** 0 to 1, as `getSea`: how much the water there, or beside it, is that of such a river */
	getRiver(x: number, z: number): number;
	/** Is that river drawn on the land from afar */
	isNarrowRiver(x: number, z: number): boolean;
	/** In the water of such a river or right at its edge, also below a road that goes over it */
	isInRiver(x: number, z: number): boolean;
	/** As `getQuayEdges`: where a river runs beside a way or a house */
	getRiverWalls(): CoastEdge[];
	/** From the land beside a river down to its bed */
	getBankHeight(x: number, z: number): number;
}

/** How the land of a tile is changed by what is built into it */
export interface Earthworks {
	readonly isEmpty: boolean;
	/** Call it once and last: it halves the say of the cells beyond the edge of the tile */
	getBuffers(): EarthworksBuffers;
	hasCell(cellX: number, cellZ: number): boolean;
	/** What a square of a changed cell is like, as bits: 1 always, 2 plain, 4 all made ground, 8 plants end in it */
	getLie(cornerX: number, cornerZ: number, size: number): number;
	isSea(x: number, z: number): boolean;
	/** What to add to the height of the untouched land */
	getChange(x: number, z: number): number;
	/** Of made ground, 0..1 */
	getShareAt(x: number, z: number): number;
	/** Is this on a steep face that was cut for a house (`houses`): too steep for anything to stand on, and steeper than the hill was there */
	isFace(x: number, z: number): boolean;
}
export interface EarthworksOptions {
	strips: Strip[];
	/** Height of the untouched land */
	getNatural: GetHeight;
	/** Makes the banks uneven: `createBumps` */
	getBump?: GetBump | null;
	coast?: Coast | null;
	/** How much higher the untouched land is than on the grid of cells, where it is known finer than that */
	getDetail?: GetHeight | null;
	/**
	 * Cuts the ground level under houses on a slope, as high as it is at their front, with a steep face behind them (#120, docs/ground.md).
	 * Only down, never up; `kept` and the shore keep their heights. Left out: as before
	 */
	houses?: HousesOnLand | null;
	/** Sets streams into the hill (tin-apocalypse#1508, docs/ground.md). Left out: as before */
	beds?: StreamBeds | null;
}

/** A house as the ground knows it: `getBuildingPads` makes them from a town */
export interface Pad {
	/** Closed or not */
	outline: GroundPoint[];
	/** The walls towards the road: the highest ground along them is the floor. None, and nothing is cut for this house */
	front: [a: GroundPoint, b: GroundPoint][];
	/** From the floor to the roof. Where a road behind the house is higher than that, the ground at its walls still ends below the roof */
	walls?: number;
}
/** A road or path, and how much along both its sides belongs to it: the sidewalk or the shoulder. `getKeptGround` makes them from a map */
export interface KeptLine extends RoadLine {
	beside?: number;
}
export interface HousesOnLand {
	/** All houses, those on flat land too: the ground before their doors stays when one below them is cut into the hill */
	pads: Pad[];
	/** What has the say over houses: roads and paths, as wide as they are */
	kept: KeptLine[];
}

/** What was built into the land of all loaded tiles. Cells are counted from Mercator 0 */
export interface EarthworksMap {
	/** Told about every tile whose land changes: its south-west corner */
	onChange: (x: number, z: number) => void;
	readonly isEmpty: boolean;
	/** `cellX`, `cellZ`: see `getFirstCell`. The buffers are kept, not copied */
	add(buffers: EarthworksBuffers, cellX: number, cellZ: number): void;
	/** Takes the same buffers that were added */
	remove(buffers: EarthworksBuffers, cellX: number, cellZ: number): void;
	getBlock(cellX: number, cellZ: number): {data: Float32Array; at: number} | null;
	getWall(cellX: number, cellZ: number): {data: Int16Array; at: number} | undefined;
	/** Up or down at a place, on the finest grid */
	getChange(x: number, z: number): number;
}

export declare function getGroundGrid(): GroundGrid;
/** Weights of the four corners of a square (0 0, 1 0, 0 1, 1 1) for a place in it, on the triangle it lies in */
export declare function getCornerWeights(squareX: number, squareZ: number, x: number, z: number): [number, number, number, number];
export declare function createEarthworks(options: EarthworksOptions): Earthworks;
export declare function createEarthworksMap(): EarthworksMap;
/** Number of the south-west cell of a tile of zoom 16 */
export declare function getFirstCell(tileX: number, tileY: number): [x: number, z: number];
/** null where the tile has no sea */
export declare function createCoast(source: CoastSource): Coast | null;
/** originX, originZ: south-west corner of the tile in the world */
export declare function createBumps(originX: number, originZ: number, land: CalmLand): GetBump;
/** Roads as they are built: level from side to side, and even along the way. `quays`: a `Coast` */
export declare function getRoadStrips(roads: RoadLine[], tileSize: number, getNatural: GetHeight, quays?: Pick<Coast, 'getQuay'> | null): Strip[];
/**
 * Beds for streams and rivers that come down a hill: level from bank to bank, and along the way only down. Flat land stays (share 0).
 * `lines`: the middles of the water, downstream. `areas`: water the map has as an area, outlines with their holes: a river is as wide as that
 */
export declare function getStreamBeds(lines: RoadLine[], areas: Rings[], tileSize: number, getNatural: GetHeight, rules?: Partial<StreamBedRules>): Strip[];
/** The untouched land of a tile, asked for once */
export declare function loadLandHeights(getHeights: GetHeights): Promise<{getAt(x: number, z: number): number}>;
/** The same four times as fine. NaN in the answer means nothing finer is known; null if that is so everywhere */
export declare function loadFineLand(getHeights: GetHeights): Promise<{getAt(x: number, z: number): number | null} | null>;
