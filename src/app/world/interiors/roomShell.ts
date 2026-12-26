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
	/** A window gets a window, a door a frame; a gap is left as it is */
	kind: 'window' | 'door' | 'gap';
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
}
