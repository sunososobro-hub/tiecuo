export interface ImprintSurface {
	depth: number;
	most: number;
	rise: number;
	packed: number;
	heal: number;
	soften: number;
	rough: number;
}

export interface Imprint {
	stamp(stamp: {
		x: number; z: number; width?: number; length?: number; yaw?: number; from?: [number, number]; press?: number; surface?: string;
	}): boolean;
	update(renderer: any, seconds: number, at: {x: number; z: number}): void;
	read(at: any, options?: {pixel?: any; normal?: any}): {height: any; slope: any; normal: any; packed: any};
	hollow(at: any): any;
	warmUp(renderer: any): void;
	setOrigin(x: number, z: number): void;
	set(options: {on?: boolean}): void;
	clear(): void;
	stats(): {passes: number; stamps: number; bytes: number; empty: boolean; dropped: number};
	dispose(): void;
}

export const IMPRINT_SURFACES: Record<'snow' | 'sand' | 'mud', ImprintSurface>;
export function createImprint(THREE: any, TSL: any, options: {
	quality?: string; size?: number; texels?: number; surfaces?: Record<string, Partial<ImprintSurface>>; origin?: [number, number];
}): Imprint;
