// The ground of the small map, kept in a picture of its own (north up) and only turned and moved until one has gone far: the shapes of
// the tiles are thousands, and filling them ten times a second costs frames
import MapTiles from "./mapTiles";

/** Pixels around what is seen: so far one can go before the ground is drawn again */
const Pad = 64;
/** It is drawn again after so long anyway: a tile that did not come is asked for again then. Milliseconds */
const KeepFor = 5000;

export default class KeptGround {
	private canvas: HTMLCanvasElement | null = null;
	private at: {x: number; y: number; scale: number; version: number; time: number} | null = null;

	/** @param radius pixels of the map one sees */
	public constructor(private readonly radius: number) {}

	/**
	 * @param context turned so that ahead is up, with the middle of the map at 0
	 * @param centre where one is, in tiles; `scale` pixels to a tile
	 * @param version another number when more tiles have come
	 */
	public draw(
		context: CanvasRenderingContext2D, tiles: MapTiles, centre: {x: number; y: number}, scale: number, metres: number, version: number
	): void {
		const size = 2 * (this.radius + Pad);
		const {at} = this;
		const now = performance.now();

		this.canvas ??= Object.assign(document.createElement('canvas'), {width: size, height: size});

		if (!at || at.scale !== scale || at.version !== version || now - at.time > KeepFor ||
			Math.hypot(centre.x - at.x, centre.y - at.y) * scale > Pad - 2) {
			const own = this.canvas.getContext('2d');

			own.setTransform(1, 0, 0, 1, 0, 0);
			own.clearRect(0, 0, size, size);
			own.translate(size / 2, size / 2);
			own.scale(scale, scale);
			own.translate(-centre.x, -centre.y);
			tiles.draw(own, centre, 1, 1, metres);
			this.at = {...centre, scale, version, time: now};
		}

		context.drawImage(this.canvas, (this.at.x - centre.x) * scale - size / 2, (this.at.y - centre.y) * scale - size / 2);
	}
}
