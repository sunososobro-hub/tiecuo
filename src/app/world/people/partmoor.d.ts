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

/** Work that is spread over frames */
interface PartmoorBudget {
	/** Steps or jobs that are left */
	readonly size: number;
	/** One step, or a generator with a step up to each `yield`. Lowest order first; the same key takes the place of the old one */
	add(work: () => unknown, options?: {order?: number; key?: unknown}): void;
	drop(key: unknown): boolean;
	run(milliseconds?: number): number;
}

/** Builds shaders and sends vertices beside the game, not in the frame that draws them first */
interface PartmoorWarmup {
	/** Something is still on its way */
	readonly busy: boolean;
	/** For what is not in the scene yet. One after the other, never fails */
	prepare(object: any): Promise<void>;
}

interface PartmoorMotionClip {
	name: string;
	seconds: number;
	metres: number;
}

/** Somebody with bones. The game sets where and how, the part works out `bones`: twelve numbers for each */
interface PartmoorMan {
	x: number;
	y: number;
	z: number;
	turn: number;
	scale: number;
	slopeX: number;
	slopeZ: number;
	look: {x: number; y: number; z: number} | null;
	carry: {L: number; R: number};
	readonly bones: Float32Array;
	readonly body: object;
	/** 1 for the nearest few */
	readonly detail: number;
	/** False makes a fresh start: no steps from the last place to this one */
	ready: boolean;
	play(name: string, options?: {from?: number; to?: number; hold?: boolean; fade?: number; legs?: boolean; speed?: number}): void;
	stop(fade?: number): void;
	hand(side: 'L' | 'R'): {x: number; y: number; z: number};
}

interface PartmoorMotion {
	near: number;
	body(bones: PartmoorPerson['bones']): object;
	person(body: object, options: {style: string; seed: number}): PartmoorMan;
	update(people: PartmoorMan[], deltaTime: number, eye: {x: number; y: number; z: number}): void;
}

/** Something about a place on the map */
type PartmoorLand = (x: number, z: number) => number;

/** Plants that grow around the camera wherever it goes, in two draw calls, or one for stones */
interface PartmoorGrove {
	readonly object: any;
	readonly near: any;
	readonly far: any;
	readonly busy: boolean;
	/** `glow`: how much light comes through leaves */
	readonly uniforms: {glow: {value: number}};
	update(deltaTime: number, camera: any): void;
	setOrigin(x: number, z: number): void;
	/** A share of all, 0 to 1 */
	setAmount(share: number): void;
	/** How many instances throw a shadow and stand nearer than that */
	within(meters: number): {near: number; far: number};
	stats(): {triangles: number; calls: number; pieces: number[]; trees: number};
	dispose(): void;
}

declare const Partmoor: {
	/** three.js itself is `any` here, see app/three/three.d.ts */
	createOutdoorLight(three: any, tsl: any, options?: Record<string, unknown>): any;
	/** Plants or stones for `createForestAround`. `load(name)` gives a scene as GLTFLoader does */
	loadForestPlants(three: any, load: (name: string) => Promise<any>, kinds: string[]): Promise<any>;
	createForestAround(three: any, tsl: any, options: Record<string, unknown>): PartmoorGrove;
	bankRules(options: {
		seed?: number;
		height: PartmoorLand;
		cover: PartmoorLand;
		edge: PartmoorLand;
		dry?: (x: number, z: number, height: number) => number;
		stony?: PartmoorLand;
		light?: number;
	}): {plants: object; stones: object};
	createBudget(options?: {ms?: number; onError?: (error: unknown) => void}): PartmoorBudget;
	createWarmup(three: any, options: {renderer: any; scene: any; camera: any}): PartmoorWarmup;
	readMotions(file: ArrayBuffer): Record<string, PartmoorMotionClip>;
	createMotion(options: {
		motions: Record<string, PartmoorMotionClip>;
		styles: Record<string, {still: string[]; moves: string[]}>;
		near?: number;
	}): PartmoorMotion;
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
	createTiming(options: {title: string; label?: () => string; extra?: () => string}): {
		/** Browser time in milliseconds, null while paused */
		frame(now: number | null): void;
		part<T>(name: string, work: () => T): T;
		stats(): {fps: number; longest: number; hitches: number; parts: Record<string, number>};
		text(): string;
		reset(): void;
		/** The three.js renderer, for the number of draw calls and new shaders */
		renderer: any;
	};
	copyText(text: string): Promise<boolean>;
	createQuality(options: {
		maxLevel: number;
		storageKey?: string;
		storage?: Storage;
		apply: (level: number) => void;
	}): {
		readonly level: number;
		readonly auto: boolean;
		tick(now: number): void;
		force(level: number): void;
		resumeAuto(): void;
	};
};
