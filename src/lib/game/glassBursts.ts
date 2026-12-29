/** A window that has just broken, map units: the middle of its hole, the way the pieces fly, and where they come to lie (#770) */
export interface GlassBurst {
	x: number;
	y: number;
	z: number;
	floor: number;
	dx: number;
	dz: number;
	scale: number;
}

/** Waiting to be drawn: three/glass.ts takes them */
export const glassBursts: GlassBurst[] = [];
