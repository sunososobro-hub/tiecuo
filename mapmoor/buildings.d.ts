// Types of the areas of a tile: buildings, houses made of the game's parts, building sites, fields, woods and all kinds of ground.
// Places, `map` and `scale` are those of roads.d.ts. Sizes are meters, if nothing else is said.
import type {KeptLine, GetHeights, GroundPoint, Pad} from './earthworks.js';
import type {Box, GroundMask, GroundPiece, GroundSettings, MapObjects, StreetLot, Thing, TilePart} from './roads.js';
import type {VectorArea, VectorFeatureCollection, VectorPolyline} from './vector.js';

/** What the outside of a building is made of. Which picture that is stays with the game */
export type BuildingMaterial =
	/** Whole flat roofs with the things that stand on them, stretched over the building */
	'roof_generic_1' | 'roof_generic_2' | 'roof_generic_3' | 'roof_generic_4' |
	'roof_tiles' | 'roof_metal' | 'roof_concrete' | 'roof_thatch' | 'roof_eternit' | 'roof_grass' | 'roof_glass' | 'roof_tar' |
	/** Wall and window in one */
	'facade_glass' |
	'facade_brick_wall' | 'facade_brick_window' | 'facade_plaster_wall' | 'facade_plaster_window' |
	'facade_wood_wall' | 'facade_wood_window' | 'facade_block_wall' | 'facade_block_window' |
	'facade_tile_wall' | 'facade_tile_window' | 'facade_pebble_wall' | 'facade_pebble_window' |
	'facade_stone_wall' | 'facade_stone_window';
/**
 * The number each material gets in `textureIdBuffer`, 0 to 255. A material that is used and has none throws; a table from before a name was
 * added keeps working as long as that is not used
 */
export type BuildingMaterialNumbers = Readonly<Record<BuildingMaterial, number>>;

/**
 * 0xRRGGBB. A list is what buildings of that kind choose from, by their id: its order and length decide which one gets which. All of these are
 * asked for, and one that is missing throws. A color added later is optional: without it an older one stands in, so nothing changes for a game
 * that does not give it
 */
export interface BuildingColors {
	/** Corrugated steel: iron roofs, factories, halls */
	iron: readonly number[];
	/** Walls the map says nothing about: small ceramic tiles and pebble dash, brick, trowelled cement */
	tile: readonly number[];
	brick: readonly number[];
	cement: readonly number[];
	factoryWall: readonly number[];
	schoolWall: readonly number[];
	/** Rolling shutters */
	shutter: readonly number[];
	/**
	 * Optional: bare wall beside a shutter. When given, a shop front is one shop for each house width with one shutter at most,
	 * and the rest of it is wall of this color, so no painted window shows through. Not one of the other colors
	 */
	shutterWall?: number;
	templeWall: number;
	templeRoof: number;
	/** The ridge with its swallowtails */
	templeRidge: number;
	/** Old farmhouses around a yard */
	courtyardWall: number;
	courtyardRoof: number;
	/** Under the upper floors of a house with an arcade: the pillars, and the ceiling of the room behind them */
	arcadePillar: number;
	arcadeCeiling: number;
}

/** One house made of the game's parts. Its front wall faces the road */
export interface PartHouseSize {
	width: number;
	depth: number;
	/** The open walkway in front of the ground floor */
	arcadeDepth: number;
}
/** The game's models of shop signs: all the same shape, their boards at the same height */
export interface ShopSignShape {
	/** How many different ones there are: `shopSign0`, `shopSign1` and so on */
	count: number;
	/** Above the foot of the model */
	boardBottom: number;
	boardTop: number;
	/**
	 * The highest point of each model, above its foot, with all that stands over the board (a blade sign): one for each of `count`.
	 * When given, no sign ends higher than its wall or hangs over a shutter: a shop takes the next one in the list that fits there, or none.
	 * Left out: as before, only the board is kept under the top of the wall (#143)
	 */
	tops?: readonly number[];
}
export interface BuildingSettings {
	materialNumbers: BuildingMaterialNumbers;
	/** For Taiwan, and the shutters of houses everywhere; other buildings elsewhere have the colors of the map */
	colors: BuildingColors;
	/** In Taiwan: how many levels a house-sized building gets that the map says nothing about, least and most. 2 to 4 when left out */
	houseLevels?: readonly [number, number];
	/** Of a house made of parts: a front has one shop sign for each */
	houseWidth: number;
	signShape: ShopSignShape;
	/** Walls that meet at less than this many degrees look round. 30 when left out */
	smoothNormalsAngle?: number;
	/** A mark on a building by its use on the map (`school`…, undefined where it says none): comes back as `isFlagged` */
	flagBuilding?: (kind: string | undefined) => boolean;
	/**
	 * On a slope the ground floor is level with the highest ground along the walls facing the nearest road (within 15 m), and no
	 * more than 3 m (or half the walls) below the highest ground under the house; the ground is asked for every 2 m along the walls.
	 * Without a road near, or left out: as before, the lowest corner, or the highest for `buildingFoundation` (#69)
	 */
	floorToRoad?: boolean;
	/**
	 * With `floorToRoad`, where `createEarthworks` got `houses`: the ground under the houses is cut level, so the hill behind one never lifts its
	 * floor off the street (#120). What is still higher at the back is the edge of a road, which is not cut: a house the map knows no height of
	 * gets more storeys where that road is higher than its roof, up to the most of `houseLevels`
	 */
	isGroundCut?: boolean;
}

/** Triangles of one building. y is the height above the sea, Mercator meters */
export interface BuildingPiece {
	type: 'extruded';
	boundingBox: Box;
	positionBuffer: Float32Array;
	normalBuffer: Float32Array;
	uvBuffer: Float32Array;
	/** One for each corner of a triangle */
	textureIdBuffer: Uint8Array;
	/** Red, green and blue for each corner */
	colorBuffer: Uint8Array;
	/** Which map object it is: its id, and whether that is a way or a relation. Two numbers */
	idBuffer: Uint32Array;
	isFlagged?: boolean;
	/** Only with `floorToRoad`: the height of the ground floor, where the walls facing the road start; same units as y (#69) */
	floorHeight?: number;
}

/** Degrees */
export interface LandBox {
	south: number;
	north: number;
	west: number;
	east: number;
}
/** Where a house made of parts stands */
export interface HouseLot extends StreetLot {
	id: number;
}
export interface TownPlan {
	/** Instead of those of the map, for everything that keeps clear of buildings */
	areas: VectorArea[];
	/** Busy streets are as wide as the room between their houses */
	polylines: VectorPolyline[];
	/** The areas to draw: without the buildings that houses on lots stand for */
	drawnAreas: VectorArea[];
	lots: HouseLot[];
}

/** Every material code there is. Codes are only ever added, never renamed or removed */
export declare function getBuildingMaterials(): BuildingMaterial[];

/** x, y and time: how far in from the walls. `polygons`: indices into `vertices`, one face for each edge of the outline */
export interface Skeleton {
	vertices: [number, number, number][];
	polygons: number[][];
}
/** Rings are closed: the first point again at the end. The outer one comes first. Null when it cannot be built */
export type BuildSkeleton = (rings: [number, number][][]) => Skeleton | null;
/**
 * Hipped and gabled roofs need straight skeletons, and no package for them is in here (docs/geometry.md). Once in every place that calls
 * `createAreas`, before it. Without one these roofs are flat, and an error is printed for each
 */
export declare function setSkeletonBuilder(build: BuildSkeleton | null): void;

/**
 * What a town in Taiwan makes of the outlines on the map: no two houses share ground, long blocks are cut into row houses, busy streets get
 * an unbroken row of shops, and plain houses of the right size become lots for the game's own. Before `createRoadSurface` and all the others,
 * which want its areas and polylines in `map`. `map` itself stays as it is, but what has not changed is shared with it
 */
export declare function planTown(options: {
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>;
	/** Of the tile */
	x: number;
	y: number;
	scale: number;
	houseSize: PartHouseSize;
	/** The streets in here get their rows whether they pass for busy or not */
	alwaysBusy?: LandBox[];
	/**
	 * No building stands on a carriageway (#73). A road whose width the map does not say gets narrower first, down to 3 m (lanes
	 * between houses) or 2.5 m a lane, and `polylines` has the new widths; what is still on the road is cut off along its edge, and
	 * is gone with less than 10 m² or 30 % left, or nowhere 2 m wide. Left as they are: bridges, what a road goes right through,
	 * `roof`, `carport` and `bridge` buildings and those which start in the air. Left out: as before
	 */
	offRoads?: boolean;
}): TownPlan;

/**
 * Buildings, building sites, fields, orchards, woods and ground. Outlines of ground lose the points nobody would see, also in `map`: they
 * have to be the same for whoever reads them afterwards
 */
export declare function createAreas(options: {
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines'>;
	/** Of `map.areas`, if not all are to be drawn: the others still count as buildings for those around them */
	drawnAreas?: VectorArea[];
	scale: number;
	ground: GroundSettings;
	buildings: BuildingSettings;
	/** Buildings, fields and building sites look as they do there; see `isInTaiwan` */
	isTaiwan?: boolean;
	/** `lodgings` of the tile reader (zoom 14, #155), in the map units of this tile: no shop signs on their buildings (#162). Left out: as if there were none */
	lodgings?: readonly {x: number; y: number}[] | null;
}): TilePart<BuildingPiece | GroundPiece | GroundMask | Thing>;
/** The ground of `MapObjects.junctions`. Asks for no heights */
export declare function createJunctions(options: {junctions: MapObjects['junctions']; ground: GroundSettings}): TilePart<GroundPiece | GroundMask>;

/** Houses made of the game's parts, `house0`, `house1` and so on, with their signs (`shopSign0`...) and the concrete under them */
export declare function createHouses(options: {
	map: VectorFeatureCollection;
	/** Of the tile */
	x: number;
	y: number;
	scale: number;
	ground: GroundSettings;
	size: PartHouseSize;
	/** How many upper floors each of the game's houses has. There has to be one with one, one with two and one with three */
	floors: readonly number[];
	/** No house along a street gets more upper floors than this, 1 to 3. 3 when left out */
	mostUpperFloors?: number;
	/** How many different shop signs there are */
	signs: number;
	lots?: HouseLot[];
	/** Rows of them along the roads of a town, wherever the map has nothing else */
	makeUpHouses?: boolean;
	/** The floor is level with the highest ground along the front, and no more than 3 m below the highest under the house; left out, the highest corner (#69) */
	floorToRoad?: boolean;
	/** As in `BuildingSettings` (#120) */
	isGroundCut?: boolean;
	/** As in `createAreas`: a house that takes in guests gets no shop sign */
	lodgings?: readonly {x: number; y: number}[] | null;
}): TilePart<GroundPiece | GroundMask | Thing>;

/**
 * The houses of a tile for `createEarthworks({houses})`: their outlines, and the walls `floorToRoad` takes for the front (#120). Roads as they
 * lie on the ground, so after `planTown`. A house without a road near has no front, and a building that starts in the air is left out
 */
export declare function getBuildingPads(options: {
	/** `drawnAreas` of `planTown`, without those the game does not draw */
	areas: VectorArea[];
	polylines: VectorPolyline[];
	scale: number;
	lots?: HouseLot[];
	/** Needed with `lots` */
	houseSize?: PartHouseSize;
}): Pad[];
/**
 * What keeps its height beside those houses, for `createEarthworks({houses: {kept}})`: every road and path, and along each road its sidewalk
 * or shoulder, as wide as its class has it in town (#120). The same `polylines` as above
 */
export declare function getKeptGround(options: {polylines: VectorPolyline[]; scale: number}): KeptLine[];

/** What can be in a front. The rule for them: docs/d3.md, tile3d/openings.ts */
export type OpeningKind = 'door' | 'shutter' | 'window';

/** On one wall: `from` and `to` along it, `bottom` and `top` in height, in the units of the wall */
export interface OpeningRect {
	from: number;
	to: number;
	bottom: number;
	top: number;
}

export interface Opening extends OpeningRect {
	kind: OpeningKind;
	/** One can really go in and out by it */
	isWayIn?: boolean;
	/** For the one shutter a home may have */
	home?: number | string;
}

/** Heights are the second number of `position`; whatever else a vertex carries is copied along */
export interface WallVertex {
	position: number[];
	uv: number[];
	textureId: number;
	normal?: number[];
}

/** The two ends of a wall seen from above */
export type WallLine = readonly [x0: number, z0: number, x1: number, z1: number];

/** Which of the openings wanted on a wall stay: none on another, a way in before a painted one, then shutter, door, window */
export function fitOpenings<T extends Opening>(openings: readonly T[]): {kept: T[]; dropped: T[]};
/** What breaks the rule among the openings of one wall, one line for each */
export function findOpeningFaults(openings: readonly Opening[]): string[];
/** Whole frames of the windows painted on a wall; `vertices` three per triangle */
export function findPaintedWindows(
	vertices: readonly WallVertex[], line: WallLine, isWindow: (textureId: number) => boolean
): OpeningRect[];
/** Convex pieces of one wall, drawn without these windows; `plainOf` gives the plain wall of a picture with windows */
export function paintOverWindows<V extends WallVertex>(
	pieces: V[][], windows: readonly OpeningRect[], line: WallLine, plainOf: (textureId: number) => number | undefined
): V[][];
/** A wall without the painted windows that reach into a place taken by a door or shutter; three vertices per triangle */
export function clearWindows<V extends WallVertex>(
	vertices: readonly V[], line: WallLine, taken: readonly OpeningRect[], plainOf: (textureId: number) => number | undefined
): V[];

/** A whole painted window that can be seen: something may be hung over it. x, y, z in the units of `BuildingPiece`, all else in meters */
export interface WindowPlace {
	/** Index into `pieces` */
	piece: number;
	/** The middle of the foot of the painted frame with its sill (the rectangle of `findPaintedWindows`), on the wall */
	x: number;
	y: number;
	z: number;
	/** A model turned by it has its front (+z) away from the wall, and +x to the right as seen from the street */
	rotation: number;
	width: number;
	height: number;
	/** Bare wall beside it as high as the frame, to the next window, the end of the wall or a sign, as seen from the street */
	left: number;
	right: number;
	/** Free air in front, no more than `reach` */
	out: number;
	/** The foot over the ground in front */
	lift: number;
	/** The picture it is painted in: where the glass is in there is known to who made it */
	textureId: number;
}
export interface RoofPlace {
	piece: number;
	x: number;
	y: number;
	z: number;
	/** +x of a model turned by it lies along the longest wall */
	rotation: number;
	/** To the nearest edge of the roof */
	clear: number;
}
export interface RoofRoom {
	piece: number;
	/** The middle of the footprint */
	x: number;
	y: number;
	z: number;
	/** +x of a model turned by it lies along its `width` */
	rotation: number;
	/** Index into `rooms` */
	room: number;
}
export interface BalconyPlace {
	piece: number;
	/** Index into `windows`: the one it is in front of */
	window: number;
	/** The middle of the foot of the storey under that window, on the wall */
	x: number;
	y: number;
	z: number;
	/** As of a window */
	rotation: number;
	/** From this floor to the next, meters */
	storey: number;
	/** The floor over the ground in front */
	lift: number;
}
export interface WallStrip {
	piece: number;
	/** On the wall, where it meets the ground */
	x: number;
	y: number;
	z: number;
	/** As of a window */
	rotation: number;
	/** From there to the top of the wall, meters */
	height: number;
}
/** A rolling shutter painted on a front: a model as large may take its place */
export interface ShutterPlace {
	piece: number;
	/** The middle of its foot, on the panel, which stands 4 cm off the wall. Of a slanted foot the lower end counts */
	x: number;
	y: number;
	z: number;
	/** As of a window */
	rotation: number;
	width: number;
	/** From the lower end of the foot to the top, meters */
	height: number;
	/** So much higher the other end of the foot is, meters: it follows the ground */
	rise: number;
	/** 0xRRGGBB */
	color: number;
	/** Free air in front, no more than `reach` */
	out: number;
	/** The lower end of the foot over the lowest ground in front. Painted ones start 8 cm over it */
	lift: number;
	/** A sign, a painted window or another shutter reaches over it */
	isCrossed: boolean;
}
/**
 * Where things may hang on the walls of the map's buildings and stand on their roofs (tin-apocalypse#1330); what hangs there is the
 * game's. Windows are left out that the end of a wall cuts, a sign or the ground covers, or that look at the next house from less than
 * 0.3 m. Doors a game cuts later it has to keep clear itself. Houses of tiles around are not known. Roofs: flat ones of buildings with windows
 */
export declare function findWallPlaces(options: {
	pieces: readonly (Pick<BuildingPiece, 'positionBuffer' | 'normalBuffer' | 'uvBuffer' | 'textureIdBuffer' | 'idBuffer'> &
		Partial<Pick<BuildingPiece, 'colorBuffer'>>)[];
	scale: number;
	/** The pictures with a window in them, by their numbers in `textureIdBuffer` */
	isWindow: (textureId: number) => boolean;
	/** Outlines (x, z) of buildings that are not in `pieces`: they stand in the way whatever their height */
	outlines?: readonly [number, number][][];
	/** Boards on the walls: the middle of their foot, size in meters */
	signs?: readonly {x: number; y: number; z: number; width: number; height: number}[];
	/** As everywhere. Without it `lift` is counted from the foot of the walls */
	getHeights?: GetHeights;
	/** Meters in front of a window that are looked at. 1.2 when left out */
	reach?: number;
	/** Least distance to the edge of a roof in meters, 1.2 when left out, and the most places on one roof, 3 */
	roofClear?: number;
	mostOnRoof?: number;
	/** Meters over the foot of a building: windows that start further up are left out, and larger things on roofs up there. With towers that saves much of the work */
	highest?: number;
	/**
	 * Larger things for the roofs, as wide and deep as they are seen from above, meters. Each gets one place on each roof that has room for
	 * all of it, whatever else is there: `roofs` and the other `rooms` may be in the same spot
	 */
	rooms?: readonly {width: number; depth: number}[];
	/** From such a thing to the edge of the roof at least, meters. 0.4 when left out */
	roomClear?: number;
	/**
	 * Something in front of a window that is wider than it, like a balcony: `half` its width, `bottom` and `top` over the floor of that storey,
	 * and the free air it needs in front, meters. Given for every window with room for it, so those of two windows side by side may overlap.
	 * Without it `balconies` is empty
	 */
	balcony?: {
		half: number; bottom: number; top: number; out: number;
		/** Only for these windows, by their building and the x, z of the middle of their foot: with few of them most of the work is saved */
		isWanted?: (piece: number, x: number, z: number) => boolean;
	};
	/**
	 * Something from the ground to the top of a wall at either end of it, like a rain pipe: bare wall to the left and right of its place as seen
	 * from the street, and the free air it needs in front, meters. No windows, shutters or signs there. Without it `strips` is empty
	 */
	strip?: {left: number; right: number; out: number};
	/**
	 * What is a rolling shutter, by its number in `textureIdBuffer` and its color, 0xRRGGBB. Gives every one that is painted, whatever is in its
	 * way: `isCrossed`, `out`, `lift` and `rise` tell. `pieces` need their `colorBuffer` then. Without it `shutters` is empty
	 */
	isShutter?: (textureId: number, color: number) => boolean;
}): Promise<{
	windows: WindowPlace[]; roofs: RoofPlace[]; rooms: RoofRoom[]; balconies: BalconyPlace[]; strips: WallStrip[]; shutters: ShutterPlace[];
}>;
