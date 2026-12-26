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
