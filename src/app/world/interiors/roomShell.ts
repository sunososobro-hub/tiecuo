// The inside faces of an opened ground floor: where to hang what one sees there (three/interiors.ts). Nothing here is
// bumped into, that is openBuilding.ts and partHouse.ts. Map units, in the coordinates of the tile

export interface ShellWall {
	ax: number;
	az: number;
	bx: number;
	bz: number;
	/** The way into the room */
	inX: number;
	inZ: number;
}

export interface Opening {
	/** Which of the walls */
	wall: number;
	/** From the a end */
	from: number;
	to: number;
	bottom: number;
	top: number;
	/** A window gets a window, a door a frame; a gap is left as it is. A `view` is a window one really looks out of */
	kind: 'window' | 'view' | 'door' | 'gap';
	/** How far its sides go back into the wall, if nothing else shows them */
	depth?: number;
}

export type FittingName = 'stairs' | 'stairRail' | 'floorRail' | 'railPost';

/** A model that stands in the room */
export interface Fitting {
	model: FittingName;
	at: [number, number, number];
	/** Where its x and its z axis point, seen from above */
	right: [number, number];
	forward: [number, number];
	scale: [number, number, number];
}

/** A bare rectangle: the edge of a floor that the stairs come up through */
export interface Panel {
	corners: number[][];
	normal: [number, number, number];
}

export interface RoomShell {
	walls: ShellWall[];
	/** Triangles seen from above */
	floor: number[][][];
	ceiling: number[][][];
	floorHeight: number;
	ceilingHeight: number;
	openings: Opening[];
	/** The same house looks the same every time */
	seed: number;
	/** Map units in a meter */
	unit: number;
	/** False where the model of the room has its own */
	hasLamps: boolean;
	fittings?: Fitting[];
	panels?: Panel[];
}
