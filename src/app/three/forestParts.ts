import '../../../partmoor/forest.js';

export interface ForestGroup {
	near: any;
	far: any;
	distant: any;
	/** The instances of the picture begin there in the buffers, 0 without `apart` */
	first?: {near: number; far: number};
	/** How many of the instances stand nearer than that. `unseen`: how many more lie right before the first, out of the view, for their shadows */
	within(meters: number): {near: number; far: number; unseen?: {near: number; far: number}};
}

/** The wood that grows around the camera, see `createForestAround` in partmoor's `forest` */
export interface AroundForest {
	object: any;
	near: any;
	far: any;
	/** The flat trees beyond the pictures, or null */
	distant: any;
	uniforms: Record<string, any>;
	rules: {big(x0: number, z0: number, x1: number, z1: number): {kind: string; x: number; y: number; z: number; scale: number}[]};
	update(deltaTime: number, camera: any): void;
	setOrigin(x: number, z: number): void;
	setAmount(share: number): void;
	first?: ForestGroup['first'];
	within: ForestGroup['within'];
	/** One for each picture the plants have, the first is the one above */
	groups: ForestGroup[];
	/** Plants with another picture, which come later. Planted once the promise of `prepare` is done; gives the new groups */
	add(assets: any, prepare?: (object: any) => Promise<unknown>): Promise<ForestGroup[]>;
	stats(): {triangles: number; calls: number; pieces: number[]; trees: number};
	dispose(): void;
}

type Place = (x: number, z: number) => number;
type Grow = (x0: number, z0: number, x1: number, z1: number) => {kind: string; x: number; y: number; z: number; scale: number}[];

export interface BankLayers {
	big: Grow;
	young?: Grow;
	under: Grow;
}

interface ForestParts {
	loadForestPlants(three: any, load: (name: string) => Promise<any>, kinds?: string[]): Promise<any>;
	/** What grows and lies on the slopes beside roads: `rules` for one `createForestAround` each */
	bankRules(options: {
		seed?: number;
		height: Place;
		/** 0 to 1: how much may grow there */
		cover: Place;
		/** Meters to the nearest road */
		edge: Place;
		dry?: (x: number, z: number, height: number) => number;
		light?: number;
		/** Meters from one tuft of grass to the next */
		tuft?: number;
		/** How many stones, 1 is the usual */
		stony?: Place;
	}): {plants: BankLayers; stones: BankLayers};
	createForestAround(three: any, tsl: any, options: {
		assets: any;
		height: Place;
		trees?: Place;
		plants?: Place;
		edge?: Place;
		/** Which big trees grow there, and how large; null leaves it to the height */
		mix?: (x: number, z: number, height: number) => {kinds: Record<string, number>; scale?: number} | null;
		/** Meters between the big trees of a kind, where it is not the usual */
		spacings?: Record<string, number>;
		ready: (x0: number, z0: number, x1: number, z1: number) => number | string | false;
		sun: any;
		/** Flat trees beyond `levels`, see FOREST_DISTANT in partmoor */
		distant?: {
			to?: number;
			most?: number;
			height?: Place;
			trees?: Place;
			ready?: (x0: number, z0: number, x1: number, z1: number) => number | string | false;
			[option: string]: any;
		};
		/** Depth first, then the color of the nearest leaf alone. `depthLift`: by how much the two may differ */
		depthFirst?: boolean;
		depthLift?: number;
		/** What is out of the view and only throws a shadow lies apart in the buffers, see `ForestGroup.first` */
		apart?: boolean;
		[option: string]: any;
	}): AroundForest;
	forestCanopy(three: any, tsl: any, options: {sun: any; size?: number; soft?: number[]; hold?: number; patchy?: number}): {
		/** Meters on the ground, its normal, meters per pixel */
		crowns(xz: any, normal: any, pixel?: any): {colour: any; normal: any; lit: any};
		wave(p: any): any;
	};
}

/** partmoor's `forest` with its types */
export default Partmoor as unknown as ForestParts;
