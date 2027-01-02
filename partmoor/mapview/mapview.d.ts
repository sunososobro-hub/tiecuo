export interface MapView {
	x: number;
	y: number;
	size: number;
	width: number;
	height: number;
	place(x: number, y: number): [number, number];
	find(px: number, py: number): {x: number; y: number};
	over(context: CanvasRenderingContext2D): void;
	ask(): void;
	zoom(times: number, px?: number, py?: number): void;
	go(x: number, y: number, size?: number): void;
	fit(points: {x: number; y: number}[], room?: number): void;
	stop(): void;
}

export function createMapView(canvas: HTMLCanvasElement, options: {
	x?: number; y?: number; size?: number;
	least?: number | ((long: number) => number); most?: number | ((long: number) => number);
	draw(context: CanvasRenderingContext2D, view: MapView): void;
	tap?(at: {x: number; y: number; px: number; py: number}): void;
	ratio?: number; slop?: number; still?: number;
}): MapView;
