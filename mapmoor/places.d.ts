// Types of what a tile makes of the places of worship and the parks on the map (#173, docs/temples-and-parks.md). Tiles are of zoom 16. Places
// in a tile are as in roads.d.ts: Mercator meters, x to the north and z to the east, in nodes `y` is what is z here. Sizes are meters
import type {GroundPoint} from './earthworks.js';
import type {GroundMaterial, Thing, TilePart} from './roads.js';
import type {VectorArea, VectorAreaRing, VectorFeatureCollection, VectorNode} from './vector.js';

/** What the map says of the place. Where it has no name, that of the building is asked */
interface Said {
	religion?: string;
	name?: string;
}
/** `worship` of the reader (`extras`), its nodes moved as all others */
export type Worship = Pick<VectorNode, 'type' | 'osmReference' | 'x' | 'y'> & {descriptor: Said} |
	{type: 'area'; osmReference: VectorArea['osmReference']; rings: VectorAreaRing[]; descriptor: Said};
export interface TempleMap {
	/** Those of the buildings are enough */
	areas: VectorArea[];
	worship?: Worship[];
}
export interface TempleRules {
	/** Values of `religion` whose places of worship look like a temple. One that names any other as well is none */
	religions: readonly string[];
	/** Where the map names no religion: a name with one of these is that of a temple, unless one of `otherFaiths` is in it too */
	names: readonly string[];
	/** In the name of a building or a place of worship: never a temple, whatever else is said */
	otherFaiths: readonly string[];
	/** Values of `building` that say little enough to be a temple; undefined where the tag has no value */
	kinds: readonly (string | undefined)[];
	/** A point beside a building belongs to it up to this far from its wall (6), */
	reach: number;
	/** if the next building is further off than that one by at least this (2), */
	lead: number;
	/** and the building is no larger than this, square meters (400) */
	mostBeside: number;
	/** A larger building is none, square meters (2000) */
	mostArea: number;
	/** Nor one with more levels, where the map says how many (5) */
	mostLevels: number;
}
/** A copy of those that count where nothing else is said */
export declare function getTempleRules(): TempleRules;
/**
 * The areas of a tile, where the buildings that are temples by the places of worship on the map have `buildingKind: 'temple'`, as those that are
 * mapped as one. To be called before anything is done to them (`planTown`). The same list where there are none; `map` is not changed
 */
export declare function markTemples(options: {
	map: TempleMap;
	/** Of the tile */
	y: number;
	/** The tiles of `getTempleTilesToAsk`, as they are on the map: `dx` to the east, `dy` to the south. Without them a building on the edge may be a temple on one tile only */
	around?: readonly {dx: number; dy: number; map: TempleMap}[];
	rules?: Partial<TempleRules>;
}): VectorArea[];
/** The tiles beside this one that have a say in it, [dx, dy] each */
export declare function getTempleTilesToAsk(options: {map: TempleMap; y: number; rules?: Partial<TempleRules>}): [number, number][];
/** What to read of those: for `getFeaturesOfTypes` */
export declare function getTempleTileTypes(): string[];

/** What a trunk keeps clear of, from its edge */
export interface ParkRoom {
	/** (1.5) */
	path: number;
	/** (2) */
	road: number;
	/** Pitches and playgrounds (3) */
	play: number;
	/** (2) */
	water: number;
	/** (3) */
	building: number;
	/** What the map has as a point, and its walls and fences (1.5) */
	thing: number;
	/** The outline of the park (1.5) */
	edge: number;
}
/** What lies on ground the map says nothing about */
type BareGround = Extract<GroundMaterial, 'concrete' | 'paving_stones' | 'gravel' | 'forest_floor' | 'soil' | 'grass' | 'sand' | 'rock' | 'asphalt' | 'cobblestone'>;
export interface ParkRules {
	/** Where the map draws nothing else (`grass`), and along the paths (`soil`) */
	material: BareGround;
	pathside: BareGround;
	/** So wide is the trodden strip on both sides of a path (0.6), and its edge breaks up over so much (0.8) */
	pathsideWidth: number;
	pathsideFringe: number;
	/** One tree for so many square meters (180). 0: none */
	treeArea: number;
	/** ([6, 10]) */
	treeHeights: readonly [number, number];
	/** Which trees, `textureId` of the things ([0, 2]) */
	treeKinds: readonly number[];
	/** With so many trees on the map the park gets no others (1), */
	leastMapped: number;
	/** nor with woods over this share of it (0.1). Each tile goes by its own piece of a park */
	leastWoods: number;
	/** One bench for so many meters each way, beside a path, where the map has none (55). 0: none */
	benchSpacing: number;
	/** From the edge of the path to the middle of a bench (0.6) */
	benchOffset: number;
	room: ParkRoom;
}
/** A copy of those that count where nothing else is said */
export declare function getParkRules(): ParkRules;
export interface Parks {
	/** To draw with the other areas (`drawnAreas` of `createAreas`): it lies under all the map draws. Not for `map.areas` */
	ground: VectorArea[];
	/** Closed, holes among them. In the units of the tile */
	outlines: GroundPoint[][];
	isInside(x: number, z: number): boolean;
	/** `tree` and `bench`. They keep clear of what the map draws and of each other; whatever else a game lays there it has to keep clear itself */
	things: TilePart<Thing>;
}
/**
 * What the parks of a tile have that the map does not draw: grass, trodden soil along the paths, some trees and benches. Null where there are no
 * parks. To be called with the houses and roads as they will be drawn, after `planTown`
 */
export declare function createParks(options: {
	/** With `parks` of the reader (`extras`), their nodes moved as all others */
	map: Pick<VectorFeatureCollection, 'areas' | 'polylines' | 'nodes' | 'parks'>;
	/** Of the tile */
	x: number;
	y: number;
	scale: number;
	rules?: Partial<Omit<ParkRules, 'room'>> & {room?: Partial<ParkRoom>};
}): Parks | null;
