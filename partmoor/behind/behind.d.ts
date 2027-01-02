export interface Freed {
	textures: any[];
	targets: number;
}
export interface BehindOptions {
	afterMs?: number;
	smallest?: number;
	renderer: () => any;
	keep?: (texture: any) => boolean;
	targets?: () => any[];
	onFree?: (freed: Freed) => void;
	onBack?: (seconds: number) => void;
}
export const BEHIND_DEFAULTS: {afterMs: number; smallest: number};
export function canSendAgain(texture: any): boolean;
export function freePictures(renderer: any, options?: Pick<BehindOptions, 'smallest' | 'keep' | 'targets'>): Freed | null;
export function createBehind(options: BehindOptions): {readonly isFree: boolean; destroy(): void};
