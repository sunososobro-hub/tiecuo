// Types of the vector tile functions. Features are data: enum values are numbers that never change meaning.

export interface Point {x: number; y: number}
export type OMBBResult = [Point, Point, Point, Point];
export type SeaBarrierKind = 'breakwater' | 'groyne' | 'seawall';
export type SidewalkSaid = 'yes' | 'no' | 'separate';
type TreeType = 'genericBroadleaved' | 'genericNeedleleaved' | 'beech' | 'fir' | 'linden' | 'oak';

export interface VectorNodeDescriptor {
	type?: 'tree' | 'rock' | 'hydrant' | 'transmissionTower' | 'utilityPole' | 'artwork' | 'adColumn' | 'windTurbine' |
	'bench' | 'picnicTable' | 'busStop' | 'memorial' | 'statue' | 'sculpture' | 'trafficSignals';
	treeType?: TreeType;
	direction?: number;
	height?: number;
	minHeight?: number;
}

export interface VectorPolylineDescriptor {
	type: 'path' | 'fence' | 'wall' | 'powerLine' | 'waterway' | 'seaBarrier' | 'bridge';
	bridgeLayer?: number;
	/** OSM `bridge:structure` as the map has it (suspension, cable-stayed, arch, ...), absent when not said */
	bridgeStructure?: string;
	barrierKind?: SeaBarrierKind;
	material?: string;
	/** OSM `name` and `ref` of a road, absent when not said. Of the road itself, not of the cycleway and sidewalks made from it */
	name?: string;
	ref?: string;
	/** Whether a road has a sidewalk on that side of its line, absent when the map does not say: `no` is not the same as not said. `separate`: drawn as a line of its own */
	sidewalkLeft?: SidewalkSaid;
	sidewalkRight?: SidewalkSaid;
	pathType?: 'roadway' | 'footway' | 'cycleway' | 'railway' | 'tramway' | 'runway';
	/** OSM highway value of a footway, as `roadClass` of a roadway */
	pathClass?: string;
	/** Of stairs (`pathClass` steps), where the tile says it: how many steps, and that they are below the ground or inside a building */
	stepCount?: number;
	isUnderground?: boolean;
	/** OSM waterway value: stream, river, canal, drain, ditch */
	waterwayType?: string;
	/** `width` of a waterway is the map's, not the usual one of its type */
	hasMappedWidth?: boolean;
	/** What it is by its neighbours (`typeLines`) */
	judged?: {rule: string; type: string; confidence: number; width?: number; waterDepth?: number; material?: string; partOf?: 'quay'; isAsMapped?: boolean};
	wallType?: 'stone' | 'concrete' | 'hedge';
	/** A wall against the sea (`wall=seawall`), see `createSeaWalls` */
	isSeaWall?: boolean;
	/** `height` of a wall against the sea is the map's, not the usual one */
	hasMappedHeight?: boolean;
	/** OSM highway value of a roadway */
	roadClass?: string;
	/** The surface tag as the map has it, see `groundMaterials.ts` */
	surface?: string;
	pathMaterial?: 'asphalt' | 'concrete' | 'dirt' | 'sand' | 'gravel' | 'cobblestone' | 'wood';
	isRoadwayMarked?: boolean;
	/** False: lines along the edges only */
	hasCenterLine?: boolean;
	fenceMaterial?: 'wood' | 'chainLink' | 'metal' | 'concrete';
	width?: number;
	height?: number;
	minHeight?: number;
	lanesForward?: number;
	lanesBackward?: number;
	side?: 'both' | 'left' | 'right';
}

export interface VectorAreaDescriptor {
	label?: string;
	type: 'building' | 'buildingPart' | 'asphalt' | 'roadwayIntersection' | 'pavement' | 'water' | 'farmland' |
		'grass' | 'sand' | 'rock' | 'pitch' | 'manicuredGrass' | 'helipad' | 'forest' | 'garden' | 'construction' |
		'buildingConstruction' | 'shrubbery' | 'roadwayArea' |
		/** As the map has it, and the ground made from it: `quays.ts` */
		'harbour' | 'quay' |
		/** Ground the map says nothing about, made of `material` (`typeGround`) */
		'ground' |
		/** A wall against the sea, kept apart from the ground: `VectorFeatureCollection.seaBarriers` */
		'seaBarrier';
	barrierKind?: SeaBarrierKind;
	material?: string;
	/** Of `ground`: over so many meters its edge breaks up into what lies beside it. Left out: as that material always does */
	fringe?: number;
	/** Of `ground`: the trodden strip along a path in a park (`createParks`). It lies on the other ground there, under all the map draws */
	isPathside?: boolean;
	/** What it is by its neighbours (`typeGround`) */
	judged?: {rule: string; type: string; confidence: number; width?: number; waterDepth?: number; material?: string; partOf?: 'quay'; isAsMapped?: boolean};
	/** Meters, of a sea barrier */
	width?: number;
	/** Water with boats, or land: a port, a breakwater */
	harbourKind?: 'basin' | 'land';
	/** Which land of a harbour it is. Tiles cut before #1018 do not say */
	harbourType?: 'port' | 'quay' | 'breakwater';
	/** Of a `quay`: the top of a breakwater, where `layQuays` keeps those apart */
	isBreakwater?: boolean;
	/** Ground that is not concrete but has the edge of a quay: a breakwater keeps its wall */
	quayEdge?: boolean;
	intersectionMaterial?: 'asphalt' | 'concrete' | 'cobblestone';
	/** The surface tag as the map has it, see `groundMaterials.ts` */
	surface?: string;
	pitchType?: 'generic' | 'football' | 'basketball' | 'tennis';
	treeType?: TreeType;
	/** A forest that is not in OpenStreetMap but in a map of land cover (`filledWoods` of the reader, docs/woods.md) */
	isFilled?: boolean;
	buildingLevels?: number;
	buildingHeight?: number;
	buildingMinHeight?: number;
	buildingRoofHeight?: number;
	buildingRoofType?: 'flat' | 'hipped' | 'gabled' | 'gambrel' | 'pyramidal' | 'onion' | 'dome' | 'round' |
		'skillion' | 'mansard' | 'quadrupleSaltbox' | 'saltbox';
	buildingRoofOrientation?: 'along' | 'across';
	buildingRoofDirection?: number;
	buildingRoofAngle?: number;
	/** The value of the building tag */
	buildingKind?: string;
	buildingFacadeMaterial?: 'plaster' | 'brick' | 'wood' | 'glass' | 'cementBlock' | 'tile' | 'pebble' | 'stone';
	buildingFacadeColor?: number;
	/** Houses cut from one outline share this seed, so one continuous wall keeps one facade (#339) */
	buildingFacadeSeed?: number;
	buildingRoofMaterial?: 'default' | 'tiles' | 'metal' | 'concrete' | 'thatch' | 'eternit' | 'grass' | 'glass' |
		'tar';
	buildingRoofColor?: number;
	buildingWindows?: boolean;
	buildingFoundation?: boolean;
	/** `building=roof`: no walls, only the roof on posts */
	buildingRoofOnly?: boolean;
	ombb?: OMBBResult;
	poi?: {x: number; y: number; z: number};
}

export type VectorDescriptor = VectorNodeDescriptor | VectorAreaDescriptor | VectorPolylineDescriptor;

/** 0 none, 1 node, 2 way, 3 relation */
export interface OSMReference {type: number; id: number}
export interface VectorNode {type: 'node'; osmReference: OSMReference; descriptor: VectorNodeDescriptor; x: number; y: number; rotation: number}
export interface VectorPolyline {type: 'polyline'; osmReference: OSMReference; descriptor: VectorPolylineDescriptor; nodes: VectorNode[]}
/** Ring type: 0 inner, 1 outer */
export interface VectorAreaRing {nodes: VectorNode[]; type: number}
export interface VectorArea {type: 'area'; osmReference: OSMReference; descriptor: VectorAreaDescriptor; rings: VectorAreaRing[]; isBuildingPartInRelation?: boolean}
// The layers a game has to ask for (`extras` of the reader, #155). Values as in OpenStreetMap, absent where it says nothing
/** `landUse`: residential, commercial, retail, industrial */
export interface LandUseDescriptor {type: 'landUse'; landUse: string}
export interface ParkDescriptor {type: 'park'}
export interface WorshipDescriptor {type: 'placeOfWorship'; religion?: string; name?: string}
/** `tourism`: hotel, guest_house, hostel, apartment */
export interface LodgingDescriptor {type: 'lodging'; tourism: string; name?: string; nameEn?: string; brand?: string; brandEn?: string; operator?: string}
/** The OSM tags `crossing` and `crossing:markings` */
export interface CrossingDescriptor {type: 'crossing'; crossing?: string; crossingMarkings?: string}
/** `barrier`: gate, lift_gate, swing_gate, sliding_gate, entrance */
export interface GateDescriptor {type: 'gate'; barrier: string}
/** It holds up the land behind it. `height` in meters, without a usual one where the map gives none */
export interface RetainingWallDescriptor {type: 'retainingWall'; height?: number}
/** A node, line or area that says this of itself */
export type VectorExtra<T, D> = T extends unknown ? Omit<T, 'descriptor'> & {descriptor: D} : never;
export interface VectorFeatureCollection {nodes: VectorNode[]; polylines: VectorPolyline[]; areas: VectorArea[]; seaBarriers?: (VectorPolyline | VectorArea)[]; bridges?: VectorPolyline[];
	/** What kind of wood grows where, for `readForestType`. Only with the option `forestTypes` and where the tile says so */
	forestTypes?: Uint8Array | null;
	/** Red and yellow lines a city has mapped. Only with the option `kerbPaint` and where the tile has them */
	kerbPaint?: MappedPaint | null;
	/** What the reader was asked for in `extras`, each only where the tile has any (#155). Apart from the lists above: nothing that draws sees them */
	landUses?: VectorExtra<VectorArea, LandUseDescriptor>[];
	parks?: VectorExtra<VectorArea, ParkDescriptor>[];
	worship?: VectorExtra<VectorNode | VectorArea, WorshipDescriptor>[];
	/** In the tiles of zoom 14 */
	lodgings?: VectorExtra<VectorNode, LodgingDescriptor>[];
	crossings?: VectorExtra<VectorNode, CrossingDescriptor>[];
	gates?: VectorExtra<VectorNode, GateDescriptor>[];
	retainingWalls?: VectorExtra<VectorPolyline, RetainingWallDescriptor>[];}
/** Points are in the units of the tile, from its south-west corner: to the north, to the east. Nothing to turn, unlike the nodes */
export interface MappedPaint {
	/** Where the real ones are: behind the edge of most roads of the map. `createRoadSurface` finds the edge each belongs to */
	lines: {kind: 'red' | 'yellow'; points: TilePoint[]}[];
	/** Outlines, holes among them, of where all lines are known: where there is none, none is painted */
	areas: TilePoint[][];
}
export interface TileAddress {x: number; y: number; zoom: number}
export interface VectorReader {getCollection(tile: TileAddress): Promise<VectorFeatureCollection>}

export type FetchVectorTile = (x: number, y: number, zoom: number) => Promise<ArrayBuffer | null>;
export interface OwnMapInfo {file: string; area: string; timestamp: string}
export interface VectorTileSourceOptions {
	/** Base address of the files */
	endpoint: string;
	/** Path under endpoint of the JSON that names the current file */
	index?: string;
	/** A tile that lives in its own small file: that file's path under endpoint, else null */
	smallMapFile?: (x: number, y: number, zoom: number) => string | null;
	/** Name of the browser store that keeps downloaded pieces */
	cacheName?: string;
	timeoutMs?: number;
	retryDelayMs?: number;
}
export interface VectorTileSource {
	fetchVectorTile: FetchVectorTile;
	getOwnMapInfo(): Promise<OwnMapInfo | null>;
}
export type FeatureTags = Record<string, string | number | boolean>;
export type TilePoint = [number, number];

export declare function createVectorTileSource(options: VectorTileSourceOptions): VectorTileSource;
export type VectorExtraName = 'landUses' | 'parks' | 'worship' | 'lodgings' | 'crossings' | 'gates' | 'retainingWalls';
export interface VectorTileReaderOptions {
	/** Also read the woods OpenStreetMap does not have, as forests with `isFilled` (docs/woods.md). Left out: as if they were not there */
	filledWoods?: boolean;
	/** Also say what kind of wood grows where, in `forestTypes` of `getCollection` (docs/forest-types.md). Left out: as if nobody knew */
	forestTypes?: boolean;
	/** Also read the red and yellow lines a city has mapped, into `kerbPaint` of `getCollection` (docs/kerb-paint.md). Left out: as if nobody knew */
	kerbPaint?: boolean;
	/** Also read these layers into the collection, under the same names (docs/vector.md). Left out: as if they were not there */
	extras?: VectorExtraName[];
}
export declare function createVectorTileReader(fetchTile: FetchVectorTile, options?: VectorTileReaderOptions): VectorReader & {
	getFeaturesOfTypes(x: number, y: number, zoom: number, types: string[]): Promise<VectorFeatureCollection>;
};
export declare function createOverpassReader(url: string): VectorReader;
export declare function createMapboxReader(endpointTemplate: string): VectorReader;
/** A pmtiles Source that keeps pieces in the browser */
export declare function createKeptSource(url: string, cacheName?: string): {
	getKey(): string;
	getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<{data: ArrayBuffer; etag?: string; cacheControl?: string; expires?: string}>;
};
/** The layers as the file has them */
export declare function readVectorTileLayers(data: ArrayBuffer): any;
export declare function decodeVectorTile(data: ArrayBuffer, size: number, tagTypes?: Record<string, number>): any;
export declare function convertCommandsToPolygon(commands: number[], extent: number, size: number): TilePoint[][];
/** As `decodeVectorTile`, of layers already read with `readVectorTileLayers` */
export declare function decodeVectorTileLayers(tile: any, tagTypes: Record<string, number>, size: number): any;
/** The type of every tag the tiles carry, as `decodeVectorTile` takes it */
export declare const vectorTileTagTypes: Readonly<Record<string, number>>;
export declare function convertCommandsToPoints(commands: number[], extent: number, size: number): TilePoint[];
export declare function convertCommandsToLineString(commands: number[], extent: number, size: number): TilePoint[][];
export declare function getBuildingParams(tags: FeatureTags): VectorAreaDescriptor;
export declare function getAreaQualifiers(tags: FeatureTags): any[];
