import '../../../partmoor/forest.js';

/** The wood that grows around the camera, see `createForestAround` in partmoor's `forest` */
export interface AroundForest {
	object: any;
	near: any;
	far: any;
	uniforms: Record<string, any>;
	rules: {big(x0: number, z0: number, x1: number, z1: number): {kind: string; x: number; y: number; z: number; scale: number}[]};
	update(deltaTime: number, camera: any): void;
	setOrigin(x: number, z: number): void;
	setAmount(share: number): void;
	within(meters: number): {near: number; far: number};
	stats(): {triangles: number; calls: number; pieces: number[]; trees: number};
	dispose(): void;
}

interface ForestParts {
	loadForestPlants(three: any, load: (name: string) => Promise<any>): Promise<any>;
	createForestAround(three: any, tsl: any, options: {
		assets: any;
		height: (x: number, z: number) => number;
		trees: (x: number, z: number) => number;
		plants: (x: number, z: number) => number;
		edge: (x: number, z: number) => number;
		ready: (x0: number, z0: number, x1: number, z1: number) => number | false;
		sun: any;
		[option: string]: any;
	}): AroundForest;
	forestCanopy(three: any, tsl: any, options: {sun: any; size?: number}): {
		/** Meters on the ground, its normal, meters per pixel */
		crowns(xz: any, normal: any, pixel?: any): {colour: any; normal: any; lit: any};
		wave(p: any): any;
	};
}

/** partmoor's `forest` with its types */
export default Partmoor as unknown as ForestParts;
