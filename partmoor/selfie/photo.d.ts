export interface FigureBox {x: number; y: number; w: number; h: number}
export interface Figure {
	at: {x: number; y: number; scale: number; mirror: boolean};
	shape: number;
	box(w: number, h: number, aspect?: number): FigureBox;
	place(w: number, h: number, aspect?: number): Figure['at'];
	move(dx: number, dy: number): Figure['at'];
	scaleTo(scale: number): Figure['at'];
	hit(x: number, y: number, w: number, h: number): boolean;
	draw(g: CanvasRenderingContext2D, w: number, h: number, picture: HTMLCanvasElement): void;
	bind(element: EventTarget, options?: {active?: () => boolean; size?: () => [number, number]; onChange?: () => void}): () => void;
}
export function createFigure(options?: Record<string, number | boolean>): Figure;
export type PhotoLayer = (g: CanvasRenderingContext2D, w: number, h: number) => void;
export function composePhoto(source: HTMLCanvasElement, options?: {
	layers?: PhotoLayer[]; lines?: string[]; size?: number; least?: number; color?: string; font?: string; shadow?: string; blur?: number;
}): HTMLCanvasElement | null;
export function isBlank(canvas: HTMLCanvasElement, by?: number): boolean;
export function photoFile(canvas: HTMLCanvasElement, name?: string, type?: string, quality?: number): Promise<File>;
export function savePhoto(file: File): void;
export function sceneTone(source: HTMLCanvasElement, options?: Record<string, number>): {bright: number; tint: number[]};
