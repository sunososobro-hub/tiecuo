/** Types for the copies of partmoor's parts in /partmoor (a plain script that sets `globalThis.Partmoor`) */
interface PartmoorPerson {
	sex: 'male' | 'female';
	/** 0 young, 1 old */
	age?: number;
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
	/** How far from the eye, metres */
	readonly away: number;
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
		make(seed: number, options?: {level?: number; sex?: 'male' | 'female'; sleeves?: boolean}): PartmoorPerson;
	};
	/** A small sheet that lies on a limb and bends with it: a wound, a bandage */
	wearOn(person: Pick<PartmoorPerson, 'mesh' | 'bones'>, options: {
		from: string;
		to: string;
		at?: number;
		long?: number;
		around?: number;
		facing?: number[];
		lift?: number;
		picture?: number[];
	}): PartmoorPerson['mesh'];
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
};
