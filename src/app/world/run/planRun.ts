// The way from one place to another along the real roads (#1442). The tiles of the map are asked for along the straight line between them, wider
// where no road goes through; the way itself is partmoor's `route`
import getMapmoor from "~/lib/mapmoor";
import fetchVectorTile from "~/lib/tile-processing/vector/providers/fetchVectorTile";
import {VectorTile} from "~/lib/tile-processing/vector/providers/pbf/VectorTile";
import MathUtils from "~/lib/math/MathUtils";
import {CarRoads} from "~/lib/game/traffic";
import {RunCourse, RunRules, Spot} from "~/lib/game/run";
import {fromTile, TileUnits, toTile, Zoom} from "~/app/ui/components/Minimap/mapTiles";

export interface PlannedRun {
	course: RunCourse;
	/** Map units */
	points: [number, number][];
	/** Half the width of the road at each piece, metres */
	halves: number[];
	scale: number;
	metres: number;
}

const AtOnce = 6;
/** Where nothing came for one of the two ends it is asked for so many times more, ms apart */
const Again = 4;
const AgainAfter = 2500;
/** Tiles to both sides of the straight line, one try after the other. A road through the hills goes far round */
const Widths = [1, 2.2, 4];
/** A way so many times as long as the straight line may have a shorter one a little farther out */
const Roundabout = 1.9;
/** What a metre counts for: a through road rather than the lanes beside it, and never a motorway */
const Costs: Record<string, number> = {motorway: Infinity, motorway_link: Infinity, unclassified: 1.1, residential: 1.3, living_street: 1.6};
/** One lane where the map does not say how many; every other road has two */
const Single = /_link$/;

/** Metres, as the road is drawn (mapmoor's `getPathWidth`) */
function getWidth({width, lanes, pathType}: Record<string, unknown>): number {
	const count = Number(lanes) || (Single.test(String(pathType)) ? 1 : 2);

	return Number(width) || (count === 1 ? 4 : count * 3);
}

const toUnits = ({lat, lon}: Spot): {x: number; z: number} => {
	const {x, y} = MathUtils.degrees2meters(lat, lon);

	return {x, z: y};
};

type Net = ReturnType<typeof Partmoor.createRoadNet>;

/** @returns false where nothing came: out at sea, or the map could not be reached just now */
async function addTile(net: Net, x: number, y: number, costs: Record<string, number>, kinds: string[]): Promise<boolean> {
	const data = await fetchVectorTile(x, y, Zoom);

	if (!data) {
		return false;
	}

	const mapmoor = getMapmoor();
	const {vectorTileTagTypes: types} = mapmoor as unknown as {vectorTileTagTypes?: Record<string, number>};
	const tile: VectorTile.Tile = mapmoor.decodeVectorTile(data, 1, types);
	const roads: Parameters<typeof Partmoor.addRoads>[2] = [];

	for (const layer of tile.layers.values()) {
		for (const {type, tags, geometry} of layer.features) {
			const kind = String(tags.pathType);

			if (type !== VectorTile.FeatureType.LineString || tags.type !== 'path' || !kinds.includes(kind)) {
				continue;
			}

			const width = getWidth(tags);

			for (const line of geometry as [number, number][][]) {
				for (const points of Partmoor.clipRoad(line, {left: 0, right: 1, top: 0, bottom: 1})) {
					roads.push({
						points: points.map(([px, py]): [number, number] => {
							const at = fromTile({x: x + px, y: y + py});

							return [at.x, at.z];
						}),
						oneway: Boolean(tags.oneway), cost: costs[kind] ?? 1, name: width / 2
					});
				}
			}
		}
	}

	Partmoor.addRoads(net, `${x}/${y}`, roads);

	return true;
}

/** The tiles within `width` of the line from a to b */
function getTilesAlong(a: {x: number; y: number}, b: {x: number; y: number}, width: number): [number, number][] {
	const found: [number, number][] = [];
	const [dx, dy] = [b.x - a.x, b.y - a.y];

	for (let x = Math.floor(Math.min(a.x, b.x) - width); x <= Math.floor(Math.max(a.x, b.x) + width); x++) {
		for (let y = Math.floor(Math.min(a.y, b.y) - width); y <= Math.floor(Math.max(a.y, b.y) + width); y++) {
			const t = Math.max(0, Math.min(1, ((x + 0.5 - a.x) * dx + (y + 0.5 - a.y) * dy) / (dx * dx + dy * dy || 1)));

			if (Math.hypot(a.x + dx * t - x - 0.5, a.y + dy * t - y - 0.5) <= width) {
				found.push([x, y]);
			}
		}
	}

	return found;
}

/**
 * @param only what a metre of these roads counts for; with it no other road is taken (「國道」, #1566)
 * @returns the way, or in words why there is none
 */
export default async function planRun(course: RunCourse, only?: Record<string, number>): Promise<PlannedRun | string> {
	const [costs, kinds] = only ? [only, Object.keys(only)] : [Costs, CarRoads];
	const [from, to] = [toUnits(course.from), toUnits(course.to)];
	const scale = MathUtils.getMercatorScaleFactor(course.from.lat);
	const straight = Math.hypot(to.x - from.x, to.z - from.z) / scale;
	const {least, most, reach} = RunRules;

	if (straight > most) {
		return `太遠了，直線最多 ${most / 1000} 公里`;
	}

	// no road between them can be shorter; a loop is none of these
	if (straight < least / 3) {
		return `太近了，路線至少要 ${least} 公尺`;
	}

	const net = Partmoor.createRoadNet({scale});
	const there: Set<string> = new Set();
	const keyOf = ([x, y]: [number, number]): string => `${x}/${y}`;
	const ends = [from, to].map((place): string => {
		const {x, y} = toTile(place);

		return keyOf([Math.floor(x), Math.floor(y)]);
	});
	const load = async (tiles: [number, number][]): Promise<void> => {
		const next = async (): Promise<void> => {
			for (let tile = tiles.pop(); tile; tile = tiles.pop()) {
				const key = keyOf(tile);
				const has = await addTile(net, ...tile, costs, kinds).catch((e): boolean => {
					console.warn('No roads of tile', key, e);

					return false;
				});

				if (has) {
					there.add(key);
				}
			}
		};

		await Promise.all(Array.from({length: AtOnce}, next));
	};
	let route: ReturnType<typeof Partmoor.findRoute> = null;

	for (const width of Widths) {
		const getMissing = (): [number, number][] => getTilesAlong(toTile(from), toTile(to), width).filter(tile => !there.has(keyOf(tile)));

		await load(getMissing());

		// while the game loads the map does not always answer in time
		for (let again = 0; again < Again && ends.some(key => !there.has(key)); again++) {
			await new Promise(resolve => setTimeout(resolve, AgainAfter));
			await load(getMissing());
		}

		if (ends.some(key => !there.has(key))) {
			return '抓不到那裡的地圖，看一下網路再試';
		}

		route = Partmoor.findRoute(net, from, to, {reach});

		if (route && route.length < Math.max(straight, TileUnits / scale) * Roundabout) {
			break;
		}
	}

	if (!route) {
		const isNear = (place: {x: number; z: number}): boolean => Partmoor.findRoute(net, place, {x: place.x + 1, z: place.z + 1}, {reach}) !== null;

		return !isNear(from) ? '起點附近沒有能跑的路（產業道路、小路不算）' : !isNear(to) ? '終點附近沒有能跑的路（產業道路、小路不算）' : '這兩點之間的路接不起來';
	}

	if (route.length < least) {
		return `太短了，路線至少要 ${least} 公尺`;
	}

	return {course, points: route.points, halves: route.names.map(Number), scale, metres: route.length};
}
