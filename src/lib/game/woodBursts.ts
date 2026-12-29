/** A door that has just been bashed in (#858), map units: chest high in the doorway, and the way into the house */
export interface WoodBurst {
	x: number;
	y: number;
	z: number;
	floor: number;
	dx: number;
	dz: number;
	scale: number;
}

/** Waiting to be drawn: three/woodChips.ts takes them */
export const woodBursts: WoodBurst[] = [];
