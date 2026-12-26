/** Types for the copies of partmoor's parts in /partmoor (a plain script that sets `globalThis.Partmoor`) */
interface PartmoorPerson {
	sex: 'male' | 'female';
	/** Scale to the person's own height */
	tall: number;
	mesh: {
		position: Float32Array;
		normal: Float32Array;
		uv: Float32Array;
		color: Float32Array;
		joints: Uint8Array;
		weights: Uint8Array;
		indices: Uint32Array;
	};
	bones: {name: string; parent: number; at: number[]; position: number[]}[];
}

declare const Partmoor: {
	createPeople(files: {male: ArrayBuffer; female: ArrayBuffer}): {
		make(seed: number, options?: {level?: number; sex?: 'male' | 'female'}): PartmoorPerson;
	};
	createDash(options: {
		parent?: HTMLElement;
		x?: number;
		y?: number;
		className?: string;
		items: {key: string; label?: string; value: string | number; hidden?: boolean}[];
	}): {
		set(values: Record<string, string | number>): void;
		show(key: string, on: boolean): void;
		destroy(): void;
	};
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
	}): PartmoorForest;
	forestCanopy(three: any, tsl: any, options: {sun: any; size?: number}): {
		/** Meters on the ground, its normal, meters per pixel */
		crowns(xz: any, normal: any, pixel?: any): {colour: any; normal: any; lit: any};
		wave(p: any): any;
	};
};

interface PartmoorForest {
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
