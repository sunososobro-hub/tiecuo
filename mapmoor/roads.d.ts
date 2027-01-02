// Types of the roads of a tile and what stands along them. Tiles are of zoom 16. Places in a tile are Mercator meters, x to the north
// and z to the east from its south-west corner; `scale` is how many of them a meter has there. Sizes are meters, if nothing else is said.
//
// `map` is a tile as a `VectorReader` gives it, but with its nodes moved to such places: x = size - y, y = x. In it `y` is what is z here.
import type {BuildingPiece, PartHouseSize} from './buildings.js';
import type {ChoiceName} from './materials.js';
import type {SettlementMap} from './settlement.js';
import type {Earthworks, GetHeights, GroundPoint} from './earthworks.js';
import type {Parks} from './places.js';
import type {OMBBResult, VectorFeatureCollection, VectorNode, VectorPolyline} from './vector.js';

/** What lies on the ground, or stands on it as a fence, a hedge or a wall. Which picture that is stays with the game */
export type GroundMaterial = 'water' | 'paving_stones' | 'asphalt' | 'cobblestone' | 'football_pitch' | 'basketball_pitch' | 'tennis_court' |
	'manicured_grass' | 'cycleway' | 'railway' | 'rock' | 'sand' | 'hedge' | 'wood_fence' | 'concrete_fence' |
	/** With its lanes: U tells how many there are */
	'asphalt_road' | 'asphalt_unmarked_road' | 'concrete_road' | 'concrete_unmarked_road' |
	'concrete_intersection' | 'wood_road' | 'helipad' | 'garden' | 'soil' | 'grass' | 'forest_floor' | 'chain_link_fence' | 'metal_fence' |
	'stone_wall' | 'concrete_wall' | 'farmland_1' | 'farmland_2' | 'farmland_3' | 'gravel' | 'dirt_road' | 'sand_road' |
	/** Over the bed of the rails: what lies between them, and the rails */
	'railway_top' | 'rail' |
	'generic_pitch' | 'concrete' | 'drain_grate' | 'manhole' | 'road_paint' | 'red_paint' |
	/** Water whose U is the distance to the bank in meters */
	'shore';
/**
 * Concrete a game may tell apart by giving it a number of its own. Without one it is drawn as it always was: `concrete` on a quay and on
 * top of a breakwater (`layQuays` with `keepBreakwaters`), `concrete_wall` for a wall against the sea. In front of houses it is `concrete`.
 * And `yellow_paint`, lines a city has mapped (`kerbPaint`): `red_paint`
 */
export type FinerMaterial = 'quay_concrete' | 'breakwater_concrete' | 'sea_wall' | 'yellow_paint' | 'drain_cover' | 'drain_inlet';
/**
 * The number each material gets in `textureIdBuffer`: 0 to 127, or up to 255 for one that never has a fringe. A material that is used and
 * has none throws; a table from before a name was added keeps working as long as that is not used
 */
export type GroundMaterialNumbers = Readonly<Record<GroundMaterial, number> & Partial<Record<FinerMaterial, number>>>;
export interface GroundSettings {
	materialNumbers: GroundMaterialNumbers;
	/** The material of single objects, as `parseGroundChoices` gives it */
	choices?: Readonly<Record<string, ChoiceName>>;
}

export interface Box {
	min: {x: number; y: number; z: number};
	max: {x: number; y: number; z: number};
}
/** The same ground for a tile in the distance, where the land has large squares only */
export interface FarGround {
	positionBuffer: Float32Array;
	normalBuffer: Float32Array;
	uvBuffer: Float32Array;
	textureIdBuffer: Uint8Array;
}
/** Triangles that lie on the ground: y is the height above it */
export interface GroundPiece extends FarGround {
	type: 'projected';
	/** What lies on what: the higher one is seen. A street is 20, painted lines are 31, land is below 10 */
	zIndex: number;
	boundingBox: Box;
	/** Which map object it comes from ("way/123") and what picked its material; only where it comes from one */
	ground?: {object: string | null; choice: 'object' | 'surface' | 'default'};
	/** Only where it differs */
	far?: FarGround;
}
/** Triangles that stand on the ground and follow it: kerbs, fences, hedges */
export interface StandingPiece extends FarGround {
	type: 'hugging';
	boundingBox: Box;
	far?: FarGround;
}
/** Triangles (x, z) of where the land is built on */
export interface GroundMask {
	type: 'mask';
	positionBuffer: Float32Array;
}
/** Something that stands at a place. Which model it is and how far it is seen is up to the game */
export interface Thing {
	type: 'instance';
	/** 'tree', 'utilityPole', 'streetLamp'...: more kinds can come. `scooter0` and so on are the paints of the game */
	instanceType: string;
	x: number;
	/** Height above the sea, Mercator meters */
	y: number;
	z: number;
	scale?: number;
	/** Radians */
	rotation?: number;
	scaleX?: number;
	scaleY?: number;
	scaleZ?: number;
	rotationX?: number;
	rotationY?: number;
	rotationZ?: number;
	/** Of a tree: which kind, 0 to 7 */
	textureId?: number;
	seed?: number;
}
export type TileFeature = GroundPiece | StandingPiece | GroundMask | Thing;

/** A part of a tile. Ask for the positions first, call back with their heights (meters), then ask for the features, once */
export interface TilePart<Feature extends TileFeature | BuildingPiece = TileFeature> {
	/** x, z pairs; null if it needs none */
	getRequestedHeightPositions(): {positions: Float64Array; callback(heights: Float64Array): void} | null;
	/** To be called within `useEarthworks` where the land of the tile is changed */
	getFeatures(): Feature[];
}

/** How `createMapObjects` opens walls, fences and hedges for the ways that go through them. What is left out is as said here */
export interface BarrierGapRules {
	/** Meters from the edge of a way to the barrier, on both sides (0.6) */
	room: number;
	/** Meters. A shorter piece that would be left at a gap is not built (1) */
	leastPiece: number;
	/** Degrees between both. A way that only runs along a barrier, and sways over it where the map is rough, opens nothing (10) */
	leastCrossing: number;
	/** Degrees. A way that goes through at less than this opens no more than if it were this; where it then runs along the barrier, nothing (20) */
	leastAngle: number;
	/** Of the ways that are bridges on the map, those the game has on the ground all the same. Left out: none, all go over the barrier */
	isLowBridge: (line: VectorPolyline) => boolean;
}

/** How `createMapObjects` keeps walls, fences and hedges off the roads beside them (#195). What is left out is as said here. Meters, degrees */
export interface BarrierRoomRules {
	/** From the edge of the asphalt to the face of the barrier (1) */
	room: number;
	/** A barrier goes no farther aside than this (4.5). What would have to is in `BarrierRoomReport.over` */
	most: number;
	/** So far aside for each meter along where it leaves its line on the map, and comes back to it (0.1) */
	bend: number;
	/** A wall that has too little room even so gets thinner, down to this (0.2) */
	thinnest: number;
	/** Parts that stay on a road are not built, nor what is left between them where it is shorter than this (1) */
	leastPiece: number;
	/** Between a road and a barrier. Within this the road runs along it, and the barrier goes aside (45) */
	sameWay: number;
	/** A bend of the barrier sharper than this is a corner: both sides of it go aside on their own, and meet again (30) */
	corner: number;
	/** `RoadSurface.shape.corners`: at the round corner of a junction the corner of a barrier is cut off (none) */
	roadCorners: GroundPoint[][];
	/** As in `BarrierGapRules`: no barrier goes aside for a road on a bridge, but for these it does */
	isLowBridge: (line: VectorPolyline) => boolean;
	/** False for a barrier that stays where it is (true) */
	isMovable: (line: VectorPolyline) => boolean;
}

export interface BarrierRoomReport {
	/** Meters of barrier on this tile that went aside, that got thinner, and that are not built since they would stand on a road */
	moved: number;
	thinned: number;
	gone: number;
	/** What would have to go farther than `most`: the OSM way, how long it is there, how far it should go, and where it starts */
	over: {way: number | null; length: number; wanted: number; at: GroundPoint}[];
	/** All barriers of the map as they stand now, for what else has to keep clear of them: `createRoadWalls` takes them in `map`. Map units */
	barriers: VectorPolyline[];
}

/** Which crossings `mappedCrossings` paints (docs/geometry.md, #172). Meters, if nothing else is said. What is left out is as said here */
export interface CrossingRules {
	/** From the middle line of a paved road: a crossing further away is not on it (1.5) */
	onRoad: number;
	/** From the edge of a junction to the middle of a crossing that belongs to it. Further on it has a stop line on both sides (25) */
	junctionReach: number;
	/** Two of them on one road, no further apart than this, are one (5) */
	samePlace: number;
	/** Degrees. Where the line people walk on is more aslant than this, the crossing goes straight over the road (30) */
	greatestSkew: number;
	/** 0 to 1: with a smaller share of its crossings on the map, a junction still gets the others by rule. 0: never (0.3) */
	leastShare: number;
	/** 1 driveways, 2 streets, 3 big roads: from here up a crossing is painted also where the map does not say whether it is (2) */
	unsaidRank: number;
}

export interface MapObjects {
	/** What the map has as single points: trees, benches, bus stops... turned to the nearest path */
	points: TilePart<Thing>;
	/** Roads, paths, rails, fences and walls */
	lines: TilePart<GroundPiece | StandingPiece | GroundMask>;
	/** Closed outlines to pave where three or more roads meet; none with a road surface, which does that itself */
	junctions: {material: 'asphalt' | 'concrete' | 'cobblestone'; points: GroundPoint[]}[];
	/** With `clearBarriers` only */
	barrierRoom?: BarrierRoomReport;
}

/** The roads of a tile as one surface. It keeps `map` and reads it again when it is asked for kerbs */
export interface RoadSurface extends TilePart<GroundPiece | StandingPiece | GroundMask> {
	readonly shape: {
		/** Closed outlines of what is paved beside the roads: corners and the middle of divided roads. Meters */
		readonly fills: GroundPoint[][];
		/** Of those, the ones at the corners of junctions */
		readonly corners: GroundPoint[][];
		/** From the edge of the paved surface, negative beside it, not further than 3 either way. All in meters */
		getDepth(x: number, z: number): number;
	};
	/** Tracks that run along a road for long lie on a bridge above it; the map does not say so */
	isViaduct(line: VectorPolyline): boolean;
	/** In meters */
	getKerbLines(): GroundPoint[][];
	/**
	 * Draws stop lines back from the edge of the road where `isTaken` says that drains or red lines lie on that outline, and gives all the
	 * paint there is then. `createStreet` calls it when it is asked for heights: ask all parts for heights before any for features. Meters
	 */
	clearEdges(isTaken: (outline: GroundPoint[]) => boolean): {points: GroundPoint[]; width: number | null}[];
	/**
	 * The red and yellow lines a city has mapped, on the edges they belong to (#175); null where the map (`kerbPaint`) says nothing. Those
	 * on the stone are in the mesh of the kerbs already, `createStreet` lays those on the road
	 */
	getEdgePaint(): EdgePaint | null;
	/** No kerb where `isWanted` says no. `createStreet` calls it with a `settlement`, for the stretches that are no town. Meters */
	keepKerbs(isWanted: (x: number, z: number) => boolean): void;
}

/** All in meters. An edge has the road on its left */
export interface EdgePaint {
	onRoad: {kind: 'red' | 'yellow'; edge: GroundPoint[]}[];
	onKerb: {kind: 'red' | 'yellow'; edge: GroundPoint[]}[];
	/** Whether all lines are known there, so that none is guessed */
	isKnown(x: number, z: number): boolean;
	/** Meters of mapped line on this tile: those laid on an edge, and those left out and why */
	report: {matched: number; noEdge: number; onRoad: number; blocked: number};
}

/** How the lines of `kerbPaint` find their edge, docs/kerb-paint.md. Meters, and degrees */
export interface MappedPaintOptions {
	/** On the front and the top of a kerb, and on the road only where there is none. On by default; off: always on the road */
	onKerb?: boolean;
	/** From a line to its edge: off the road (14), and on it (3) */
	reach?: number;
	inside?: number;
	/** Between the two (25) */
	maxAngle?: number;
	/** So much of a house may lie between the two (2.5) */
	throughHouse?: number;
	/** Round a corner a line goes on along the edge, which may be so much longer there (6) */
	cornerSlack?: number;
	/** Two lines at one edge this far from each other are those of a road drawn to the side of the real one ([2.5, 12]), if the inner one is so far on the road (-0.4) */
	roadWidth?: [number, number];
	nearEdge?: number;
	/** Shorter gaps are closed (1), shorter pieces left out (1) */
	leastGap?: number;
	leastPiece?: number;
}

/** A house at a street: the middle of its front and the way that faces, in meters */
export interface StreetLot {
	x: number;
	z: number;
	fx: number;
	fz: number;
	/** Room between the front and the road, in a row of shops: scooters stand there */
	strip?: number;
}
type Outlines = {points: GroundPoint[]}[][];
export interface StreetOptions {
	map: VectorFeatureCollection;
	/** Of the tile */
	x: number;
	y: number;
	scale: number;
	ground: GroundSettings;
	/** How many paints the scooters of the game have */
	scooterColors: number;
	/** Of the house on a lot */
	houseWidth: number;
	lots?: StreetLot[];
	/** Nothing stands on it. With `clearEdges` its stop lines make room for the drains, and the red lines stop at its paint. With `getEdgePaint`
	 * the lines a city has mapped are laid, and none is guessed there */
	roadSurface?: Pick<RoadSurface, 'shape' | 'getKerbLines'> & Partial<Pick<RoadSurface, 'clearEdges' | 'keepKerbs' | 'getEdgePaint'>> | null;
	/** Water and harbours, for the scooters along them; in the units of the tile */
	shore?: {water: Outlines; basins: Outlines; ports: Outlines} | null;
	/** Of the units of the tile: nothing is stood there. `isFace` of the earthworks keeps poles, pots and scooters off the faces cut behind houses (#120) */
	isFace?: ((x: number, z: number) => boolean) | null;
	/** Those of `createParks`: no scooters, street trees, pots, weeds or things of a sidewalk in them, and no concrete before houses. Utility poles and lights stay (#173) */
	parks?: Pick<Parks, 'outlines' | 'isInside'> | null;
	/**
	 * What kind of place this is, from `getSettlement` (#162). Where it is no town there are no sidewalks, red lines and drain covers, and the poles are
	 * 'plainPole' and 'plainPoleTransformer', which the game needs models for. Left out: everything is a town, as it always was
	 */
	settlement?: SettlementMap | null;
	/** No paving stones on the side of a road where the map says there is no sidewalk (`sidewalkLeft`, `sidewalkRight`, #162). Off when left out */
	mappedSidewalks?: boolean;
	/** What is left out stays as in `getVillageDefaults` */
	village?: Partial<VillageRules>;
	/**
	 * What lies on the drains (#196): concrete plates (`drain_cover`) with a grate every few meters (`drain_inlet`), and rows of grates (`drain_grate`) only
	 * in hollows and where one drives into a car park. Their U and V are those of meshmoor's `road/drain_covers`, which the game has to draw them with.
	 * `true`: as in `getDrainCoverDefaults`. Left out: grates all along, one picture to a meter
	 */
	drainCovers?: boolean | Partial<Omit<DrainCoverRules, 'sheet'>> & {sheet?: Partial<DrainCoverRules['sheet']>} | null;
}

/** What lies on the drains along a street. Meters */
export interface DrainCoverRules {
	/** From grate to grate (6), and how much of that is more or less by chance (0.2) */
	spacing: number;
	jitter: number;
	/** A piece of drain shorter than this has no grate (2) */
	shortest: number;
	/** No two grates nearer than this, but in a row (2) */
	least: number;
	/** A crossing this near to the corner has its grate on the side away from it, one farther away on both (12) */
	corner: number;
	/** A place is low when the drain is higher by `dip` (0.2) on both sides of it, within `reach` (40). By `hollow` (0.5): a row of grates */
	dip: number;
	hollow: number;
	reach: number;
	/** How long a row is in a hollow (6), and on either side of the way into a car park (3) */
	hollowRow: number;
	parkingRow: number;
	/** How much of the concrete is laid with each strip of `sheet.concrete`, in any unit ([2, 1, 1]) */
	shares: readonly number[];
	/**
	 * The picture: `strips` side by side across it (4), which of them are concrete ([0, 1, 2]) and which grates (3); `plates` along it (4), each `plate`
	 * long (0.5); `margin` is left out at both sides of a strip, as a share of the picture (1/512)
	 */
	sheet: {strips: number; concrete: readonly number[]; grate: number; plates: number; plate: number; margin: number};
}
export declare function getDrainCoverDefaults(): DrainCoverRules;

/** How a road through a village looks. Meters */
export interface VillageRules {
	/** A change from town to village or back along a road that is over again after so many meters is none (60) */
	steady: number;
	/** Concrete along the edge of the road where a town would have its sidewalk (0.5). 0: bare earth */
	shoulder: number;
	/** Concrete before a house up to this far from the road (8) */
	yardReach: number;
	/** From pole to pole (34), and how much of that is more or less by chance (0.2) */
	poleSpacing: number;
	poleJitter: number;
	/** How much higher or lower a pole may be, as a share (0.04). Its wires go along */
	poleSize: number;
	/** The share of the poles with a transformer (0.12) */
	transformers: number;
	/** The share of the lamps of a town that a village has (0.5) */
	lamps: number;
}
export declare function getVillageDefaults(): VillageRules;

/** Where a road through a village runs along a hill. Meters */
export interface RoadWallRules {
	/** It is a hill from so much rise per meter on (0.3), over so many meters from the edge of the road (10) */
	slope: number;
	over: number;
	/** From the edge of the road to the wall (0.95) */
	room: number;
	/** How high a wall is (0.8 to 3): as high as the bank is where the ledge on top of it ends */
	lowest: number;
	highest: number;
	/** How far back that ledge goes at most (6), and how much it rises for each meter (0.05) */
	deepest: number;
	rise: number;
	thickness: number;
	/** Shorter ones are not built (6) */
	leastLength: number;
	/** None before a house so near behind it (12), and none through a thing so near to its face (1) */
	houseRoom: number;
	thingRoom: number;
	/** The share of the places along the top with a clump of grass (0.55) */
	plants: number;
	/** Of the walls of the map: none is guessed this near to one (8), how high a tagged one is built at most (8), and its ledge where no bank meets it (1) */
	mappedReach: number;
	mappedHighest: number;
	mappedLedge: number;
}
export declare function getRoadWallDefaults(): RoadWallRules;

export interface RoadWalls {
	/** Upright walls and the ledges on top of them. U and V of a side as in `SeaWalls.walls` */
	walls: StandingPiece;
	/** What is in the way: lines along the foot, six numbers each, as in `SeaWalls.faces` */
	faces: Float32Array;
	/** What one can stand on: triangles, x, height and z of each corner in map units; the heights are those of the map */
	ledges: Float32Array;
	/** 'shrubbery' along the top */
	plants: Thing[];
}

/**
 * Upright walls that hold the hill beside a road through a village, with a ledge of grass on top (#162); null where there are none. The land stays as it is:
 * they stand before the bank. Not at junctions and ways, before houses, in water or through what the map or the game has there
 */
export declare function createRoadWalls(options: {
	/** With only the roads that lie on the ground */
	map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>;
	settlement: SettlementMap;
	scale: number;
	/** In meters, of the ground as it is drawn: after all that changes it */
	getHeights: GetHeights;
	materialNumbers: GroundMaterialNumbers;
	/** `concrete_wall` and `grass` when left out */
	material?: GroundMaterial | FinerMaterial;
	ledgeMaterial?: GroundMaterial;
	rules?: Partial<RoadWallRules>;
	/** What stands beside the roads already; map units */
	things?: {x: number; z: number}[];
	/** As `village.steady` of `createStreet` */
	steady?: number;
	/**
	 * `retainingWalls` of the tile reader (#155), map units. Built where the map has them, in villages and elsewhere, as high as `height` says or else
	 * as the bank behind, open where a way goes through; no wall is guessed beside one. Left out: as if the map had none
	 */
	retainingWalls?: readonly {descriptor: {height?: number | string}; nodes: readonly {x: number; y: number}[]}[] | null;
}): Promise<RoadWalls | null>;

/** Where the carriageways are, for everything that stands on the ground. In meters */
export interface RoadSpace {
	/** To the nearest edge of a road, below zero on one; may be Infinity from a few meters on */
	gap(x: number, z: number): number;
	/** Where a thing of `radius` meant for a place stands: there, beside the road, or nowhere */
	place(x: number, z: number, radius: number): GroundPoint | null;
	/** On the middle of the nearest road */
	nearest(x: number, z: number): GroundPoint | null;
}

/** One lane, as traffic drives it. Points and sizes of everything about lanes are in meters */
export interface Lane {
	/** The middle of it, the way it is driven. Where it has a stop line, it ends in the middle of that */
	points: GroundPoint[];
	width: number;
	/** 3: the big roads, 2: streets, 1: driveways, alleys and parking */
	rank: number;
	/** The same for the lanes side by side that go the same way */
	road: number;
	/** Among them: 0 is next to the traffic that comes the other way */
	index: number;
	/** In `connectors`: the ways on. None where it is cut at its end, or where nobody may go on */
	next: number[];
	/** By the border of the tile: it goes on in the tile next door, see `joinLaneGraphs` */
	isCutAtStart: boolean;
	isCutAtEnd: boolean;
	/** A stop line is painted across its end */
	hasStopLine: boolean;
	/** At its end are traffic lights */
	hasSignals: boolean;
	/** Cars wait this far before its end, behind the scooters; 0 without a box for them */
	scooterBox: number;
	/** The rest is only there with `motorways`. A lane of a motorway, or of a ramp */
	motorway?: 'main' | 'ramp';
	/** Every way on from its end comes onto a lane that others drive on: they go first */
	givesWay?: true;
	/** At its end one may leave the road that it goes on with */
	leaves?: true;
}
/** A way through a junction, or on to where there are more or fewer lanes */
export interface LaneConnector {
	/** In `lanes` */
	from: number;
	to: number;
	/** In `junctions` */
	junction: number;
	/** `back`: turning round at the end of a road */
	turn: 'left' | 'ahead' | 'right' | 'back';
	/** From the last point of the one lane to the first of the other */
	points: GroundPoint[];
	/** Where motorways and ramps join: it comes onto a lane that others drive on, and they go first */
	givesWay?: true;
	/** Where they part: it leaves the main road */
	leaves?: true;
}
export interface LaneJunction {
	x: number;
	z: number;
	/** How many roads meet: 1 is a dead end, at 2 only the lanes change */
	roads: number;
	hasSignals: boolean;
}
/** Where a scooter waits that turns across the other traffic in two steps */
export interface LaneTurnBox {
	x: number;
	z: number;
	/** Unit direction it faces then */
	dx: number;
	dz: number;
	junction: number;
	/** The lane it came on, and the one behind it: it goes on when that one may */
	from: number;
	behind: number;
}
/** Each junction is in one tile only, with all its connectors. Lanes may reach a few meters over the border to one */
export interface LaneGraph {
	lanes: Lane[];
	connectors: LaneConnector[];
	junctions: LaneJunction[];
	turnBoxes: LaneTurnBox[];
}

export interface ParkingLotOptions {
	/** Any shape, in either direction, closed or not. Meters, as everything here */
	outline: GroundPoint[];
	/** What stands on the lot: nothing is laid over it */
	holes?: GroundPoint[][];
	/** Where vehicles come in, on the outline. Without any the bays are only connected with each other */
	gates?: GroundPoint[];
	/** Sets the sizes that are not given: 2.5 x 5.5 m and an aisle of 6 m (5.5 m for bays at up to 60 degrees), or 0.9 x 2.2 m and 2 m */
	kind?: 'car' | 'scooter';
	bayWidth?: number;
	bayDepth?: number;
	/** Degrees between a bay and its aisle, 30 to 90 (90) */
	angle?: number;
	aisleWidth?: number;
	/** Length of the islands at the ends of the rows, 0 for none (1.2 for cars, 0 for scooters) */
	islandLength?: number;
}
export interface ParkingBay {
	/** The middle of it */
	x: number;
	z: number;
	/** Unit direction of a vehicle that drove in nose first */
	dx: number;
	dz: number;
}
export interface ParkingLot {
	bays: ParkingBay[];
	bayWidth: number;
	bayDepth: number;
	/** The middle lines of where one drives, for both directions: connected with each other, and with the gates */
	aisles: {points: GroundPoint[]; width: number}[];
	/** Closed outlines */
	islands: GroundPoint[][];
}

/** Lays things on the ground, cut along the squares of the land. Places and sizes are Mercator meters */
export interface GroundBuilder {
	/** The area within the rings. `uvScale`: size of one repeat. `isPlanted`: grass that does not end where the ground is made */
	addPolygon(params: {
		material: GroundMaterial; height?: number; uvScale?: number; isOriented?: boolean; stretch?: boolean; isAcross?: boolean;
		addUsageMask?: boolean; isPlanted?: boolean;
	}): void;
	/** A strip along every ring to be drawn in ragged patches; 128 is added to its number */
	addFringe(params: {width: number; material: GroundMaterial}): void;
	/** A strip along the first ring. `before` and `after`: where the line goes on, for the angle of its ends */
	addPath(params: {
		material: GroundMaterial; width: number; uvFollowRoad: boolean; uvScale?: number; uvScaleY?: number; uvMinX?: number; uvMaxX?: number;
		height?: number; side?: 'both' | 'left' | 'right'; before?: GroundPoint | null; after?: GroundPoint | null;
	}): void;
	/** Upright along the first ring. `width`: of one repeat */
	addFence(params: {minHeight: number; height: number; width: number; material: GroundMaterial}): void;
	/** A wall with a top along the first ring */
	addExtrudedPath(params: {width: number; height: number; material: GroundMaterial; textureScaleX: number; textureScaleY: number}): void;
	getGeometry(): GroundPiece;
	getTerrainMaskGeometry(): GroundMask;
}

/** Place in the tile and what the picture has there */
export type CutCorner = [x: number, z: number, u: number, v: number];
export interface CutTriangles {
	position: number[];
	uv: number[];
	/** Of made ground, 0..1; always 0 for what is not soft */
	share: number[];
}

/** Rings: outer ones and holes lie together, told apart by the way they turn. Whole numbers: millimeters */
export type PolygonArea = {X: number; Y: number}[][];
/** Adding, cutting and growing areas on the ground. Points are meters */
export interface PolygonTools {
	/** Outlines in any order and direction, over each other or not */
	getArea(outlines: GroundPoint[][]): PolygonArea;
	unite(...areas: PolygonArea[]): PolygonArea;
	subtract(area: PolygonArea, other: PolygonArea): PolygonArea;
	intersect(area: PolygonArea, other: PolygonArea): PolygonArea;
	/** Grown by `distance`, or shrunk when it is negative. Corners that move outwards become round, if `isRound` is not false */
	grow(area: PolygonArea, distance: number, isRound?: boolean): PolygonArea;
	/** Inner corners get this radius, and gaps narrower than twice that are closed */
	close(area: PolygonArea, radius: number): PolygonArea;
	/** Outer corners get this radius, and what is narrower than twice that goes */
	round(area: PolygonArea, radius: number): PolygonArea;
	/** A strip along a line, half to each side */
	getStrip(line: GroundPoint[], width: number): PolygonArea;
	getDisc(middle: GroundPoint, radius: number): PolygonArea;
	/** All rings as closed lines, the first point again at the end */
	getRings(area: PolygonArea): GroundPoint[][];
	/** Each piece with its holes, not closed. Slivers below `minSize` square meters (0.05) are left out */
	getPieces(area: PolygonArea, minSize?: number): {outer: GroundPoint[]; holes: GroundPoint[][]}[];
}

/** Every material code there is. Codes are only ever added, never renamed or removed */
export declare function getGroundMaterials(): GroundMaterial[];
/** The codes a game may leave out of its table, each with the one that is used in its place */
export declare function getFinerMaterials(): Record<FinerMaterial, GroundMaterial>;
/**
 * `hasRoadSurface`: `createRoadSurface` paves the junctions, and the roads run on below it. `hasSeaWalls`: `createSeaWalls` builds the
 * walls against the sea, and they are left out here. `areas`: after `layQuays`, for the ways on breakwaters it kept apart.
 * `openBarriers`: walls, fences and hedges have a gap where a way goes through (#156); without it they run on across it. `bridges` of
 * the map then says which ways go over them. `markMotorways`: the U of a motorway and of its ramps says that it is one, so that the game can
 * draw it another way: U is below 0 there, and never on any other road. It is the same road, in the same place.
 * `clearBarriers`: walls, fences and hedges go aside where a road would be too near (#195), before `openBarriers` cuts them open; concrete lies
 * between both. Then `areas` has to be there with the houses and the water, and each tile builds them up to its edge only
 */
export declare function createMapObjects(options: {
	map: Pick<VectorFeatureCollection, 'nodes' | 'polylines'> & Partial<Pick<VectorFeatureCollection, 'areas' | 'bridges'>>;
	scale: number; ground: GroundSettings; hasRoadSurface?: boolean; hasSeaWalls?: boolean; openBarriers?: boolean | Partial<BarrierGapRules>;
	clearBarriers?: boolean | Partial<BarrierRoomRules>; markMotorways?: boolean;
}): MapObjects;
export declare function getBarrierRoomDefaults(): BarrierRoomRules;
/** Poles, towers and the wires between them, from the map */
export declare function createPowerlines(options: {
	map: VectorFeatureCollection; scale: number;
	/** As for `createStreet`: poles of the map stay where they are, and where it is no town they are plain ones */
	settlement?: SettlementMap | null;
	village?: Partial<VillageRules>;
}): TilePart<Thing>;
/** Boulders and giant taro along the waterways, clear of houses */
export declare function createBanks(options: {map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>; scale: number}): TilePart<Thing>;
/** How the stairs of the map are built (#174). Meters, slopes in meters up for each meter along */
export interface StairRules {
	/** Of one step; what there is to climb is shared out evenly, so each is a little more or less */
	rise: number;
	/** The same where the land is steeper than stairs */
	steepRise: number;
	/** What is walked on between the curbs, where the map gives no width */
	width: number;
	/** Of the curb on either side, and how far it stands out above the edges of the steps */
	curb: number;
	curbHeight: number;
	/** From one edge to the next where the land is steep */
	tread: number;
	/** The same where the steps would be higher than `leastOver` above the land otherwise, and the least of all, where there is no room */
	steepTread: number;
	leastOver: number;
	leastTread: number;
	/** Where one step would be longer than this, a few of them come together with a landing behind */
	longTread: number;
	/** So many, `tread` apart */
	group: number;
	/** Land that climbs less than this for `flatLength` stays a path */
	leastSlope: number;
	flatLength: number;
	/** It goes up and down again by less than this: no stairs of their own on the way back */
	dip: number;
	/** What climbs less than this in all stays a path */
	leastClimb: number;
	/** The steps are at least so far above the highest land under them */
	lift: number;
	/** Where the land beside the middle is higher than that by more than this, the stairs end at it: they are narrower, down to `leastWidth` */
	bank: number;
	/** Foot of the sides, below the land */
	foot: number;
	/** Kept between the stairs and a wall; where less than `leastWidth` is left there are none */
	toHouse: number;
	leastWidth: number;
	/** Kept from the edge of a road without a sidewalk */
	toRoad: number;
	/** In a built-up place the steps are concrete: so near to a house */
	townReach: number;
}

export interface Stairs {
	/** To be drawn with the fences; null where there are none. Its `far` is empty: in the distance the path below is all there is */
	steps: StandingPiece | null;
	/** Where one stands on them, for `createStairFinder`. Nine numbers each: x, z of four corners and the height above the sea, all in map units */
	stands: Float32Array;
	/** Of the ways with `highway=steps` on this tile: how many have a step anywhere, and how many stay a path because the land is level there */
	built: number;
	left: number;
}

/**
 * The stairs of the map step by step (#174, docs/geometry.md). The land is not changed: each tread lies over the highest land below it and the
 * sides go down into the slope. Nobody has to call it: the paths of `createMapObjects` stay as they are, below the steps.
 * `map`: `polylines` without those that are up on a bridge, `areas` with the houses that are drawn. `getHeights`: on the land as it is changed
 */
export declare function createStairs(options: {
	map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>;
	scale: number;
	ground: GroundSettings;
	getHeights: GetHeights;
	/**
	 * Map units in a meter of height, for `stands`, where the game takes another one for the height of its land than `scale`: on a hill of 300 m
	 * the scale of a tile four levels up is some centimeters off. Left out: `scale`
	 */
	heightScale?: number;
	/** Where houses made of parts stand, and what one measures: with one, the other is needed */
	lots?: StreetLot[];
	houseSize?: PartHouseSize;
	rules?: Partial<StairRules>;
}): Promise<Stairs>;
export declare function getStairDefaults(): StairRules;
/** How high one stands on the stairs of a tile at a place in it, null beside them. Of two over each other the higher one */
export declare function createStairFinder(stands: Float32Array): (x: number, z: number) => number | null;

/**
 * Corners, junctions, painted lines, dividers and kerbs of the roads of a town. `mappedCrossings`: people cross where `crossings` of the map
 * says (the reader gives them with `extras: ['crossings']`; their nodes have to be moved like all others), and only junctions without any
 * get them by rule (#172). Without it, and where the map has none, all are made up by rule. Give `createLaneGraph` the same.
 * `mappedPaint`: how `kerbPaint` of the map is laid, where it is there
 */
export declare function createRoadSurface(options: {
	map: VectorFeatureCollection; scale: number; materialNumbers: GroundMaterialNumbers; mappedCrossings?: boolean | Partial<CrossingRules>;
	mappedPaint?: MappedPaintOptions;
}): RoadSurface;
/** What a town in Taiwan has along its roads: sidewalks, red lines, drains, poles, lights, trees, pots, weeds and parked scooters */
export declare function createStreet(options: StreetOptions): TilePart<GroundPiece | GroundMask | Thing>;

/**
 * The lanes of the hard-paved roads and the ways from one to another, as the arrows and lines of `createRoadSurface` tell them. Without
 * motorways, unless they are asked for. Nothing is worked out before it is asked for. `drivesLeft`: traffic on the left. `mappedCrossings`:
 * as the road surface was given it. Lanes end at the stop lines of junctions; they run on through a crossing between two junctions
 */
export declare function createLaneGraph(options: {
	map: Pick<VectorFeatureCollection, 'nodes' | 'polylines' | 'crossings'>; scale: number; drivesLeft?: boolean; motorways?: boolean | MotorwayLanes;
	mappedCrossings?: boolean | Partial<CrossingRules>;
}): LaneGraph;
/** Motorways and ramps in the lane graph. Sizes in meters */
export interface MotorwayLanes {
	/** The tiles of `getLaneTilesAround`, moved as `map` is. Without them roads that part or join near the border may lie on each other */
	around?: {dx: number; dy: number; map: Pick<VectorFeatureCollection, 'nodes' | 'polylines'>}[];
	/** Roads that part are one junction until they have left each other, at the most for so long (250; 25 without `around`) */
	reach?: number;
	/** So much of their edges may still lie on each other then (0.5) */
	overlap?: number;
}
/** The tiles next door that the lanes of the motorways here depend on: [to the east, to the south]. None for a tile without motorways */
export declare function getLaneTilesAround(map: Pick<VectorFeatureCollection, 'polylines'>): [number, number][];
/** All of it as numbers, for another thread. Only `unpackLaneGraph` of the same copy of this code is sure to read them */
export declare function packLaneGraph(graph: LaneGraph): Float32Array;
/** Places come back to less than a tenth of a millimeter */
export declare function unpackLaneGraph(data: Float32Array): LaneGraph;
/** Pairs of indices: which lane of `from` goes on into which one of `to`, a tile next to it. `offset`: from its corner to that of `to` */
export declare function joinLaneGraphs(from: Pick<LaneGraph, 'lanes'>, to: Pick<LaneGraph, 'lanes'>, offset: GroundPoint): [number, number][];

/** Bays, aisles and islands on a parking lot. All empty where no row with its aisle fits, or no gate leads to one. Throws for sizes no lot has */
export declare function layoutParkingLot(options: ParkingLotOptions): ParkingLot;

/** `surfaces`: closed outlines of road surface, `walls`: of what nothing is pushed into. All in meters */
export declare function createRoadSpace(options: {
	roads: {points: GroundPoint[]; halfWidth: number}[]; surfaces?: GroundPoint[][]; walls?: GroundPoint[][];
}): RoadSpace;
/** The same from a map. `fills`: `RoadSurface.shape.fills` */
export declare function createMapRoadSpace(options: {
	map: Pick<VectorFeatureCollection, 'polylines' | 'areas'>; scale: number; fills?: GroundPoint[][];
}): RoadSpace;
/** Changes `map`: its poles and towers step off the roads, with the ends of their lines; one without room is taken out */
export declare function movePolesOffRoads(options: {
	map: {nodes: VectorNode[]; polylines: VectorPolyline[]}; space: Pick<RoadSpace, 'place'>; scale: number;
}): void;
/** The things that stay. Those that stood on a road are moved beside it, and changed */
export declare function keepOffRoads<Kind extends Thing>(options: {
	things: Kind[]; space: RoadSpace; scale: number; getHeights: GetHeights;
}): Promise<Kind[]>;

/** `ombb`: the smallest box around the rings, where the map has it already. Rings of areas are closed: the first point is there twice */
export declare function createGroundBuilder(options: {
	rings: {points: GroundPoint[]; isHole?: boolean}[]; materialNumbers: GroundMaterialNumbers; zIndex?: number; ombb?: OMBBResult | null;
}): GroundBuilder;
/**
 * Everything laid on the ground while `build` runs is cut to these earthworks. There is one place for this, here: whoever lays ground on
 * the same tile has to do it through this function. Not across an `await`. null: the land is as it was
 */
export declare function useEarthworks<Result>(earthworks: Earthworks | null, build: () => Result): Result;
/** For ground a game cuts itself, within `useEarthworks` */
export declare function isCellChanged(cellX: number, cellZ: number): boolean;
/** The part of a triangle in one changed cell. `isSoft`: plants and water, which end where the ground is made */
export declare function cutInCell(corners: CutCorner[], cellX: number, cellZ: number, isSoft: boolean, out: CutTriangles, isWater?: boolean): void;

/** Made with Clipper, which is large: a game that needs the same should ask here and not bring its own */
export declare function getPolygonTools(): PolygonTools;

/** Rough boxes around the islands: which tiles get what only Taiwan has */
export declare function isInTaiwan(lat: number, lon: number): boolean;
