// Types of the room in a wood (src/tile3d/forestRoom.ts, docs/placement.md)

/** In the coordinates of the tile, x north and y east, in map units from its south-west corner */
export interface ForestRoomMap {
	areas: readonly {descriptor: {type?: string}; rings: readonly {nodes: readonly {x: number; y: number}[]}[]}[];
	polylines: readonly {
		descriptor: {type?: string; pathType?: string; width?: number; judged?: {type: string}};
		nodes: readonly {x: number; y: number}[];
	}[];
	nodes: readonly {descriptor: {type?: string}; x: number; y: number}[];
}

/** What lies on the ground: streets with their corners, sidewalks, the concrete in front of houses */
export interface ForestRoomLaid {
	zIndex: number;
	positionBuffer: ArrayLike<number>;
}

export interface ForestRoomGrid {
	/** Pixels along each side, with `padding` more than the tile on each side. Rows go north, columns east */
	size: number;
	padding: number;
	/** The meters that 255 and 0 of a pixel stand for */
	reach: number;
	lowest: number;
}

/**
 * @param scale map units per meter here
 * @returns `size` × `size` numbers, 0 to 255 standing for `lowest` to `reach` of `getForestRoomGrid`; null where the tile has no wood
 */
export declare function getForestRoom(input: {map: ForestRoomMap; scale: number; laid?: readonly ForestRoomLaid[]}): Uint8Array | null;

/** Meters of room at a place in the tile, from 0 to 1 towards the north and the east */
export declare function readForestRoom(room: Uint8Array, north: number, east: number): number;

/** The numbers of the grid above, for a game that got this code at run time */
export declare function getForestRoomGrid(): ForestRoomGrid;
