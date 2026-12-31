export interface Swimmers {
	object: any;
	update(deltaTime: number, point?: {x: number; y: number; z: number}): void;
	set(changes: {at?: number[]; between?: number[]; range?: number[]; bob?: number}): void;
	dispose(): void;
}
export function createShoal(THREE: any, TSL: any, options: Record<string, unknown>): Swimmers;
export function createManta(THREE: any, TSL: any, options: Record<string, unknown>): Swimmers;
