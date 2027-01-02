import type {LaneGraph} from "../../../../mapmoor/roads";

/** A carriageway of a tile, in the coordinates of the tile */
export interface TileRoad {
	/** As the map has it: `primary`, `residential`… */
	roadClass: string;
	/** x, z of the middle of the road */
	points: [number, number][];
	/** Half the width of the carriageway, map units */
	half: number;
	oneway: boolean;
	/** It has a deck of its own, see `app/three/bridges.ts` */
	isBridge?: boolean;
	/** What it is made of on the map: `asphalt`, `concrete`, `gravel`… */
	material?: string;
}

/** A parking lot of a tile, in the coordinates of the tile */
export interface TileLot {
	outline: [number, number][];
	/** Outlines of what is built on it or reaches over it, and of its holes */
	buildings: [number, number][][];
	/** What stands about there: trees, poles */
	things: [number, number][];
}

/** Where the game has a house of its own made of parts. Meters in the tile, x north and z east, and the way its front looks */
export interface OwnLot {
	/** The same number always gives the same one of the game's houses */
	id: number;
	x: number;
	z: number;
	fx: number;
	fz: number;
}

/** A tree of the game's own where the map has none: map units in the tile, x north and z east, and meters high */
export interface OwnTree {
	x: number;
	z: number;
	height: number;
}

/**
 * What a game hangs on the map code (#1044). The map asks and hands the answers on, it does not know what they are for.
 * They run where the tiles are made, in a worker: no page and no state of the game. Without them it is just the map
 */
export interface TileHooks {
	/** All carriageways of a tile, packed as the game wants them: comes back as `roads` of the tile */
	packRoads?: (roads: TileRoad[]) => Float32Array;
	/** The same for the lanes on them: `graph` works out mapmoor's lane graph, `scale` is how many map units a meter is. Comes back as `lanes` */
	packLanes?: (graph: () => LaneGraph, roads: TileRoad[], scale: number) => Float32Array;
	/** The parking lots, `scale` as above: comes back as `parking` */
	packParking?: (lots: TileLot[], roads: TileRoad[], scale: number) => Float32Array | null;
	/** A mark on a building by its use on the map (`school`…, undefined where it says none): comes back in `flagBuffer` */
	flagBuilding?: (kind: string | undefined) => boolean;
	/**
	 * True where the game puts something of its own: buildings of the map with their middle there are not made. The town
	 * around still counts them as buildings. `x` north and `z` east, in Mercator meters of the world
	 */
	isTaken?: (x: number, z: number) => boolean;
	/** Houses of the game's own on ground where the map has nothing (#1148) */
	getLots?: (tileX: number, tileY: number) => OwnLot[];
	/** For a tile with its middle here: the levels of houses the map says nothing about, and the most upper floors of those along streets. Empty: as the map code has it */
	getHouseLevels?: (lat: number, lon: number) => {houseLevels?: [number, number]; mostUpperFloors?: number};
	/** True where the outline of a building of the map (x north, z east, Mercator meters) is in the way of something of the game's: it is not made */
	isCrossed?: (ring: [number, number][]) => boolean;
	/** True where the game lets no plant of the map stand, in Mercator meters */
	isBare?: (x: number, z: number) => boolean;
	/** Trees the game plants itself (#1148): those on a road are left out */
	getTrees?: (tileX: number, tileY: number) => OwnTree[];
	/** True where a wire from a to b (map meters) hangs across something of the game's: it is not strung, the poles stay (#1163) */
	isStrungAcross?: (ax: number, az: number, bx: number, bz: number) => boolean;
	/**
	 * Ways of the map whose decks the game brings itself (`own` of the rules of bridges), and where a place of such a road is on them, in
	 * Mercator meters: cars go there. Only by the place, so that tiles agree
	 */
	ownDecks?: {
		ways: readonly number[];
		moveTo: (x: number, z: number) => [number, number];
		/** Is the decks' end behind this place of such a way: from there on the map keeps it */
		isPast?: (way: number, x: number, z: number) => boolean;
	};
	/** Does the game lay a track of its own over this piece of railway (#1163), from and to in map meters: then the map's is not painted */
	isReplacedRail?: (ax: number, az: number, bx: number, bz: number) => boolean;
}
