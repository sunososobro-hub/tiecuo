/** See resolution.js: how many pixels to draw while there is time to spare, only numbers */
export interface Resolution {
	readonly pixels: number;
	setBase(base: number): void;
	reset(): void;
	tick(ms: number, frame: {gap: number; beat: number; code: number; card: number | null; skip?: boolean}): -1 | 0 | 1;
}

export function createResolution(options?: Record<string, number>): Resolution;
