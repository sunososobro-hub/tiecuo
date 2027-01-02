export type PortraitTrouble = '' | 'missing' | 'saving' | 'memory';
export type PortraitRefusal = 'early' | 'busy' | 'slow' | 'released' | 'failed';
export interface PortraitFile {roots: string[]; path: string; bytes: number; hash: string}
export interface Portrait {
	readonly loaded: boolean;
	readonly busy: boolean;
	readonly took: number;
	load(): Promise<void>;
	cut(source: HTMLVideoElement | HTMLCanvasElement, options?: {guard?: HTMLCanvasElement | null; timeout?: number}): Promise<HTMLCanvasElement>;
	release(): void;
}
export const PORTRAIT_FILES: Record<'runtime' | 'glue' | 'wasm' | 'model', PortraitFile>;
export function portraitTrouble(options?: {memory?: number; env?: object}): PortraitTrouble;
export function createPortrait(options?: Record<string, unknown>): Portrait;
