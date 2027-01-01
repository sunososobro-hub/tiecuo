export type Side = 'left' | 'right';

export interface Sideways {
	readonly phone: boolean;
	/** null while the picture is not turned */
	readonly turned: Side | null;
	readonly side: Side;
	readonly held: 'portrait' | 'landscape';
	readonly installed: boolean;
	readonly fullscreenMissing: boolean;
	readonly fullscreenRefused: boolean;
	hold(way: 'portrait' | 'landscape'): void;
	turnRound(): void;
	enter(): Promise<{full: boolean; locked: boolean}>;
	start(): Promise<{full: boolean; locked: boolean}>;
	leave(): Promise<void>;
	onBeforeTurn(listener: (next: Side | null, before: Side | null) => void): () => void;
	onTurn(listener: (next: Side | null, before: Side | null) => void): () => void;
	destroy(): void;
}

export function createSideways(options?: {
	hold?: 'portrait' | 'landscape';
	sideKey?: string | null;
	tapToEnter?: boolean;
}): Sideways;
