export interface CutoutLook {bright?: number; smooth?: number; calm?: number; tint?: number[] | null}
export interface Cutout {
	readonly picture: HTMLCanvasElement | null;
	readonly ready: boolean;
	readonly loaded: boolean;
	readonly level: number;
	readonly rate: number;
	readonly glare: number;
	look: CutoutLook;
	load(): Promise<void>;
	step(source: HTMLVideoElement | HTMLCanvasElement, now?: number): Promise<boolean>;
	dress(person: HTMLCanvasElement): HTMLCanvasElement;
	stop(): void;
	release(): void;
}
export const CUTOUT_FILES: {version: string; roots: string[]; hashes: Record<string, string>};
export function createCutout(options?: Record<string, unknown>): Cutout;
