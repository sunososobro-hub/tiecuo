// Photo mode (#1405) looks at the world through a lens of its own: what it is asked and answers, each frame, by
// controls/FreeControlsNavigator.ts. Where the person stands, and everything that reads it, stays as it was

export interface View {
	/** The eyes of the person, Mercator meters as the camera has them */
	eye: {x: number; y: number; z: number};
	/** Which way they look, radians: `yaw` grows to the right, `pitch` downwards */
	yaw: number;
	pitch: number;
	/** Where the camera of the game would be */
	camera: {x: number; y: number; z: number};
	/** Carried along in the seat of the train */
	isSeated: boolean;
	aspect: number;
	seconds: number;
}

export interface Aim {
	x: number;
	y: number;
	z: number;
	yaw: number;
	pitch: number;
	/** Meters from the person, 0: not in the picture */
	distance?: number;
}

export interface Lens {
	/** From the bottom to the top of the picture, degrees */
	fov: number;
	/** null: as the game looks */
	aim(view: View): Aim | null;
}
