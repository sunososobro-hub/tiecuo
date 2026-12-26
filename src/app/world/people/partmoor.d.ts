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
