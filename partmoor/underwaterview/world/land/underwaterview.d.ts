export function createUnderwaterView(THREE: any, TSL: any, options?: {
	level?: number; color?: number[]; clarity?: number; sun?: number[]; quality?: 'high' | 'low'; hide?: any[];
}): {
	object: any;
	attach(scene: any): () => void;
	apply<T>(material: T): T;
	update(renderer: any, camera: any, deltaTime?: number): number;
	set(changes: {sun?: number[]; light?: number}): void;
};
