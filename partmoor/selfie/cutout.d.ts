export interface CutoutLook {bright?: number; smooth?: number; tint?: number[] | null}
export interface Cutout {
	readonly picture: HTMLCanvasElement | null;
	readonly ready: boolean;
	readonly loaded: boolean;
	readonly level: number;
	readonly rate: number;
	look: CutoutLook;
	load(): Promise<void>;
	step(source: HTMLVideoElement | HTMLCanvasElement, now?: number): Promise<boolean>;
	stop(): void;
	release(): void;
}
export const CUTOUT_FILES: {version: string; roots: string[]; hashes: Record<string, string>};
export function createCutout(options?: Record<string, unknown>): Cutout;
