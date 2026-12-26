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

declare const Partmoor: {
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
	placeAction(element: HTMLElement, options?: {side?: 'right' | 'center'; right?: number; bottom?: number; avoid?: HTMLElement[]; gap?: number}): {
		update(): void;
		destroy(): void;
	};
	guardTouch(elements: HTMLElement[], options?: {during?: string}): () => void;
	press(element: HTMLElement, on: {up?(info: {x: number; y: number; ms: number; tap: boolean; cancelled: boolean}): void}): {destroy(): void};
	createScreen(options?: {onChange?(now: {kind: 'computer' | 'upright' | 'sideways'}): void}): {
		readonly kind: 'computer' | 'upright' | 'sideways';
		destroy(): void;
	};
};
