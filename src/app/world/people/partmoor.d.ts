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
	/** three.js itself is `any` here, see app/three/three.d.ts */
	createOutdoorLight(three: any, tsl: any, options?: Record<string, unknown>): any;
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
};
