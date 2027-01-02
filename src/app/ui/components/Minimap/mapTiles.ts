// The ground of the two maps (#1401): what the vector tiles around have, as shapes to fill and lines to draw
import getMapmoor from "~/lib/mapmoor";
import fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";
import type {NamedRoad} from "~/lib/game/roadName";

export const Zoom = 16;
/** Map units of one tile */
export const TileUnits = 2 * Math.PI * 6378137 / 2 ** Zoom;
/** So many are asked for at once: a street in town has a big tile */
const AtOnce = 4;
const AgainAfter = 30000;

/** Map units into tile numbers with their fraction: x of the map is north, z east */
export const toTile = ({x, z}: {x: number; z: number}): {x: number; y: number} => (
	{x: z / TileUnits + 2 ** Zoom / 2, y: 2 ** Zoom / 2 - x / TileUnits}
);
export const fromTile = ({x, y}: {x: number; y: number}): {x: number; z: number} => (
	{x: (2 ** Zoom / 2 - y) * TileUnits, z: (x - 2 ** Zoom / 2) * TileUnits}
);

/** Shapes of one tile, in parts of it (0 to 1, east and south). One path for all that looks the same */
interface Shapes {
	areas: Map<string, Path2D>;
	/** By width in metres */
	roads: Map<number, Path2D>;
	named: NamedRoad[];
}

const Building = '#8d8a82';
const Water = '#3f6f9a';
const RoadColor = '#e8e4d8';

function toShapes(tile: VectorTile.Tile): Shapes {
	const shapes: Shapes = {areas: new Map(), roads: new Map(), named: []};
	const into = <K>(paths: Map<K, Path2D>, key: K): Path2D => {
		if (!paths.has(key)) {
			paths.set(key, new Path2D());
		}

		return paths.get(key);
	};
	const trace = (path: Path2D, points: VectorTile.Point[]): void => {
		points.forEach(([x, y], i) => i === 0 ? path.moveTo(x, y) : path.lineTo(x, y));
	};

	for (const layer of tile.layers.values()) {
		for (const feature of layer.features) {
			const {type, pathType, ref, name} = feature.tags;

			if (feature.type === VectorTile.FeatureType.Polygon) {
				const color = type === 'building' ? Building : type === 'water' ? Water : null;

				if (color) {
					(feature.geometry as VectorTile.Point[][]).forEach(ring => trace(into(shapes.areas, color), ring));
				}
			} else if (feature.type === VectorTile.FeatureType.LineString && type === 'path') {
				const kind = String(pathType);
				const width = /motorway|trunk|primary|secondary|tertiary/.test(kind) ? 12 : /foot|path|steps|cycle/.test(kind) ? 2 : 7;
				const lines = feature.geometry as VectorTile.Point[][];

				lines.forEach(line => trace(into(shapes.roads, width), line));

				if (ref || name) {
					shapes.named.push({lines, ref: ref ? String(ref) : '', name: name ? String(name) : ''});
				}
			}
		}
	}

	return shapes;
}

/** The tiles that were asked for. The game's own reading of the map keeps them in the browser, so most come from there */
export default class MapTiles {
	/** Null while it is on its way */
	private readonly tiles: Map<string, Shapes | null> = new Map();
	private readonly queue: [number, number][] = [];
	private loading: number = 0;

	/** @param onLoad there is more to draw */
	public constructor(private readonly onLoad: () => void = (): void => {}) {
	}

	private async load(x: number, y: number): Promise<void> {
		const key = `${x}/${y}`;

		this.loading++;

		try {
			const data = await fetchVectorTile(x, y, Zoom);

			if (data) {
				const mapmoor = getMapmoor();
				// no function, so not among `MapmoorNeeds`
				const {vectorTileTagTypes: types} = mapmoor as unknown as {vectorTileTagTypes?: Record<string, number>};

				// coordinates in parts of a tile, so the tile size is 1. The number of a road and its name are in the tiles once
				// mapmoor cuts them in (sunososobro-hub/mapmoor#155); until then there is none
				this.tiles.set(key, toShapes(mapmoor.decodeVectorTile(data, 1, types && {...types, ref: types.pathType, name: types.pathType})));
				this.onLoad();
			}
		} catch (e) {
			console.warn('No small map for tile', key, e);
			window.setTimeout(() => this.tiles.delete(key), AgainAfter);
		}

		this.loading--;
		this.next();
	}

	private next(): void {
		while (this.loading < AtOnce && this.queue.length > 0) {
			this.load(...this.queue.shift());
		}
	}

	/** What is there of the tiles around the centre, the rest is fetched, the nearest first; what lies far off is let go */
	private take(centre: {x: number; y: number}, across: number, down: number): {x: number; y: number; shapes: Shapes}[] {
		const found: {x: number; y: number; shapes: Shapes}[] = [];
		const away = (x: number, y: number): number => Math.hypot(x + 0.5 - centre.x, y + 0.5 - centre.y);

		for (const key of Array.from(this.tiles.keys())) {
			const [x, y] = key.split('/').map(Number);

			if (away(x, y) > Math.hypot(across, down) + 4) {
				this.tiles.delete(key);
			}
		}

		// looked elsewhere meanwhile: those come first
		for (const [x, y] of this.queue.splice(0)) {
			this.tiles.delete(`${x}/${y}`);
		}

		for (let x = Math.floor(centre.x - across); x <= Math.floor(centre.x + across); x++) {
			for (let y = Math.floor(centre.y - down); y <= Math.floor(centre.y + down); y++) {
				const key = `${x}/${y}`;

				if (!this.tiles.has(key)) {
					this.tiles.set(key, null);
					this.queue.push([x, y]);
				} else if (this.tiles.get(key)) {
					found.push({x, y, shapes: this.tiles.get(key)});
				}
			}
		}

		this.queue.sort((a, b) => away(...a) - away(...b));
		this.next();

		return found;
	}

	/**
	 * Draws the ground. The context has the tiles as its units already, with their numbers as coordinates
	 * @param across tiles to either side of the centre, and `down` above and below it
	 * @param metres of one tile there
	 * @param least nothing is drawn thinner, metres: seen from far up a lane would vanish
	 */
	public draw(
		context: CanvasRenderingContext2D, centre: {x: number; y: number}, across: number, down: number, metres: number,
		least: number = 0, withHouses: boolean = true
	): void {
		const near = this.take(centre, across, down);

		// areas of all tiles first, so a tile drawn later does not cover the roads of the one before
		for (const pass of ['areas', 'roads'] as const) {
			for (const {x, y, shapes} of near) {
				context.save();
				context.translate(x, y);

				if (pass === 'areas') {
					shapes.areas.forEach((path, color) => {
						if (withHouses || color !== Building) {
							context.fillStyle = color;
							context.fill(path);
						}
					});
				} else {
					context.strokeStyle = RoadColor;
					context.lineCap = 'round';
					context.lineJoin = 'round';
					shapes.roads.forEach((path, width) => {
						if (width > 2 || withHouses) {
							context.lineWidth = Math.max(width, least * (width > 7 ? 1.6 : 1)) / metres;
							context.stroke(path);
						}
					});
				}

				context.restore();
			}
		}
	}

	/** The roads with a name in the tile of this place, and where in the tile it is */
	public getNamed(at: {x: number; y: number}): {roads: NamedRoad[]; x: number; y: number} {
		const [x, y] = [Math.floor(at.x), Math.floor(at.y)];

		return {roads: this.tiles.get(`${x}/${y}`)?.named ?? [], x: at.x - x, y: at.y - y};
	}
}

/** The way gone so far, in the units of the tiles */
export function drawTrack(context: CanvasRenderingContext2D, track: readonly ({x: number; z: number} | null)[], width: number): void {
	let isOn = false;

	context.beginPath();

	for (const point of track) {
		if (point) {
			const {x, y} = toTile(point);

			if (isOn) {
				context.lineTo(x, y);
			} else {
				context.moveTo(x, y);
			}
		}

		isOn = point !== null;
	}

	context.strokeStyle = '#35a7ff';
	context.lineWidth = width;
	context.lineCap = context.lineJoin = 'round';
	context.stroke();
}

/** An arrow head, its middle at 0, 0, up */
export function drawMe(context: CanvasRenderingContext2D): void {
	context.fillStyle = '#ffd400';
	context.strokeStyle = '#222';
	context.lineWidth = 3;
	context.beginPath();
	context.moveTo(0, -24);
	context.lineTo(14, 17);
	context.lineTo(0, 7);
	context.lineTo(-14, 17);
	context.closePath();
	context.stroke();
	context.fill();
}

/** A round mark with a letter in it */
export function drawMark(context: CanvasRenderingContext2D, x: number, y: number, text: string, color: string): void {
	context.font = 'bold 18px system-ui, sans-serif';
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.fillStyle = color;
	context.beginPath();
	context.arc(x, y, 14, 0, Math.PI * 2);
	context.fill();
	context.fillStyle = '#fff';
	context.fillText(text, x, y + 1);
}

export const OwnMark: [string, string] = ['車', '#c2410c'];

/** The way of 「跑山計分」 (#1442), in the units of the tiles */
export function drawWay(context: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], width: number): void {
	context.beginPath();
	points.forEach(([px, pz], i) => {
		const {x, y} = toTile({x: px, z: pz});

		if (i === 0) {
			context.moveTo(x, y);
		} else {
			context.lineTo(x, y);
		}
	});
	context.strokeStyle = '#ff8a1f';
	context.lineWidth = width;
	context.lineCap = context.lineJoin = 'round';
	context.stroke();
}

export const StartMark: [string, string] = ['起', '#1d8a4a'];
export const FinishMark: [string, string] = ['終', '#b3261e'];
export const BackMark: [string, string] = ['回', '#b8860b'];
