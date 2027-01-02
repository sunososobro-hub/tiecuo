// Types of the heights of the land. Places are Mercator meters (x to the north, z to the east), heights meters, if nothing else is said.
import type {EarthworksMap} from './earthworks.js';

/** Heights of a tile, 512 x 512 */
export type FetchHeights = (x: number, y: number, zoom: number) => Promise<Float32Array>;

export interface HeightSourceOptions {
	/** A pmtiles file in the format of tools/dem/build.py */
	url: string;
	/** Fills in where the file has nothing or cannot be reached */
	fallback: FetchHeights;
	/** Has the last word on every tile: `ExtraLand.addTo` */
	addOwn?: (heights: Float32Array, x: number, y: number, zoom: number) => Float32Array | Promise<Float32Array>;
	/** Name of the browser store that keeps downloaded pieces */
	cacheName?: string;
	timeoutMs?: number;
	/** Move our own heights one pixel east and north, to where the map has them. Off unless asked for */
	alignToMap?: boolean;
}
export declare function createHeightSource(options: HeightSourceOptions): {fetchHeights: FetchHeights};
/** NaN where the file has nothing */
export declare function decodeHeightTile(data: ArrayBuffer): Float32Array;
/** Our own heights moved one pixel east and north; a new array */
export declare function alignToMap(heights: Float32Array): Float32Array;

export interface TerrariumOptions {
	/** Address up to the zoom: `<endpoint>/<zoom>/<x>/<y>.png` */
	endpoint: string;
	/** A quarter of a tile did not come and stays at 0 */
	onError?: (error: Error) => void;
	timeoutMs?: number;
	/** Waits before trying again */
	retryDelaysMs?: readonly number[];
}
/** Only where there is a document: it reads pictures */
export declare function createTerrariumSource(options: TerrariumOptions): {fetchHeights: FetchHeights};
/** From RGBA pixels; the sea floor comes as 0 */
export declare function decodeTerrarium(pixels: Uint8ClampedArray): Float32Array;

export interface HeightBitmap {
	readonly data: Float32Array;
	fetchNearest(x: number, y: number): number;
	downscale(): HeightBitmap;
}
export interface HeightLoaderTile {
	/** A tile nobody uses is dropped at the next `update` */
	tracker: {use(owner: unknown): void; release(owner: unknown): void; isUsed(): boolean};
	levels: Map<number, HeightBitmap>;
	setLevel(level: number, bitmap: HeightBitmap): void;
	getLevel(level: number): HeightBitmap | undefined;
}
export interface HeightLoaderParams {
	fetchHeights: FetchHeights;
	/** Also keep the tiles as they come, a megabyte each: level 0. The half size, level 1, is always there */
	keepsFullSize: boolean;
}
/** Two tiles at a time; nothing is fetched unless `update` is called again and again */
export interface HeightLoader {
	getOrLoadTile(x: number, y: number, zoom: number, owner: unknown): Promise<HeightLoaderTile>;
	update(): void;
	getTile(x: number, y: number, zoom: number): HeightLoaderTile | null;
	getBitmap(x: number, y: number, zoom: number, level: number): HeightBitmap | null | undefined;
}
export declare function createHeightLoader(params: HeightLoaderParams): HeightLoader;

export interface HeightProvider {
	readonly heightLoader: HeightLoader;
	/** What roads change about the land. Tiles bring it with them */
	readonly earthworks: EarthworksMap;
	update(): void;
	/** True (as it begins): the ground is flat, at 0 */
	setFallbackState(value: boolean): void;
	/** The ground as it is drawn next to the camera. null where it is not loaded. applyMercatorScale: height in Mercator meters */
	getHeightGlobalInterpolated(x: number, y: number, applyMercatorScale: boolean): number | null;
	/** The land as the survey has it, without roads */
	getLandHeight(x: number, y: number, applyMercatorScale: boolean): number | null;
}
/** Zoom of the tiles that are asked for, and of the level that is read: 12 and 13 read the half size */
export declare function createHeightProvider(requestZoom: number, bitmapZoom: number, params: HeightLoaderParams): HeightProvider;

export interface ExtraLandOptions {
	/** A place of the land on the map, and what that is in its own meters (x to the east, z to the south; 0 when left out) */
	origin: {lat: number; lon: number; x?: number; z?: number};
	/** The land and the sea around it that its files have, in its own meters */
	box: {x0: number; x1: number; z0: number; z1: number};
	/** A pmtiles file of heights: 512 x 512 uint16, (meters + 100) * 50, each less the one before it in the row, 0 for nothing; zoom 13 and those the ground is made of */
	heightUrl?: string;
	/** Instead of `heightUrl` */
	getHeightTile?: (zoom: number, x: number, y: number) => Promise<ArrayBuffer | null>;
	/** The file of its map tiles, as `getMapFile` gives it back */
	mapFile?: string;
	/** The map has it from this zoom on, 13 when left out: farther away a tile holds its neighbors too */
	leastMapZoom?: number;
	cacheName?: string;
	timeoutMs?: number;
}
/** A piece of land that is not on the map of the world */
export interface ExtraLand {
	/** Mercator meters in a meter */
	readonly scale: number;
	/** From its own meters to the map, back, and to degrees */
	toMap(x: number, z: number): {x: number; z: number};
	toOwn(x: number, z: number): {x: number; z: number};
	toDegrees(x: number, z: number): {lat: number; lon: number};
	isOnTile(x: number, y: number, zoom: number): boolean;
	hasMap(x: number, y: number, zoom: number): boolean;
	/** `mapFile` where `hasMap`, else null: for `smallMapFile` of `createVectorTileSource` */
	getMapFile(x: number, y: number, zoom: number): string | null;
	/** A tile of heights with the land in it; the tile itself where there is none or the file cannot be reached */
	addTo(heights: Float32Array, x: number, y: number, zoom: number): Promise<Float32Array>;
	/** The heights four times as fine. Never rejects; a failure is tried again by the next call */
	loadFine(): Promise<void>;
	/** null before `loadFine` and off the land. Under the sea 0 */
	getLand(x: number, z: number): number | null;
	/** With the floor of the sea, below 0 */
	getFloor(x: number, z: number): number | null;
}
export declare function createExtraLand(options: ExtraLandOptions): ExtraLand;
