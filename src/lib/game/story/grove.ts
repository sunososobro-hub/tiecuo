// The wood around the player's house in the survival story (#1148, W8), where the map has open ground: trees of the map's own kind, behind
// and beside the yard. The way to the road, the sides people come from and the car stay free. Only where they stand, no drawing
import MathUtils from "~/lib/math/MathUtils";
import {HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import type {OwnTree} from "~/lib/tile-processing/tile3d/hooks";
import {share} from "../ledger";
import {createYard, findAtHouse, getHouseFrame, getHouseMiddle, placeTowards} from "./house";
import type {Outbreak} from "./scenario";

/** `home.trees` of outbreak.json */
export interface GroveNumbers {
	/** At most so many: fewer where there is no room */
	count: number;
	/** Metres from the middle of the house to the last ones */
	reach: number;
	/** Metres between two trunks at least, and to the yard */
	gap: number;
	/** Metres high, from the lowest to the highest */
	height: [number, number];
}

type Home = Outbreak['home'];

const Zoom = 16;
/** Metres to both sides of the ways people come along */
const WayFree = 7;
const Tries = 30;

/** The same ones every time: Mercator metres north and east, and how high each is */
export function planGrove(home: Home): {x: number; z: number; height: number}[] {
	const {count, reach, gap, height: [least, most]} = home.trees;
	const frame = getHouseFrame(home);
	const {scale} = frame;
	const middle = getHouseMiddle(frame);
	const isYard = createYard({...home, yard: home.yard + gap / 2, drive: home.drive + gap / 2});
	const ways = home.from.map(way => findAtHouse(frame, placeTowards(frame, way, reach * 2)));
	const isInTheWay = (at: {x: number; z: number}): boolean => {
		const {out, right} = findAtHouse(frame, at);

		return out > 0 && Math.abs(right) < HouseWidth / 2 + home.yard || ways.some(way => {
			const length = Math.hypot(way.out, way.right);
			const along = Math.max(0, (out * way.out + right * way.right) / length);

			return Math.hypot(out - way.out / length * along, right - way.right / length * along) < WayFree;
		});
	};
	const trees: {x: number; z: number; height: number}[] = [];

	for (let i = 0; i < count * Tries && trees.length < count; i++) {
		const draw = (what: string): number => share(`grove ${home.lot} ${i} ${what}`);
		const [turn, away] = [draw('turn') * Math.PI * 2, Math.sqrt(draw('away')) * reach * scale];
		const at = {x: middle.x + Math.cos(turn) * away, z: middle.z + Math.sin(turn) * away};

		if (!isYard(at.x, at.z) && !isInTheWay(at) && trees.every(({x, z}) => Math.hypot(x - at.x, z - at.z) > gap * scale)) {
			trees.push({...at, height: least + (most - least) * draw('height')});
		}
	}

	return trees;
}

const Groves: WeakMap<Home, ReturnType<typeof planGrove>> = new WeakMap();

/** Those that stand in this tile, in its own coordinates: map units from its corner */
export function getGroveTrees(home: Home, tileX: number, tileY: number): OwnTree[] {
	if (!Groves.has(home)) {
		Groves.set(home, planGrove(home));
	}

	const corner = MathUtils.tile2meters(tileX, tileY + 1, Zoom);
	const size = MathUtils.getTileSizeInMeters(Zoom);

	return Groves.get(home).map(({x, z, height}) => ({x: x - corner.x, z: z - corner.y, height}))
		.filter(({x, z}) => x >= 0 && z >= 0 && x < size && z < size);
}

/** Everything wrong with `home.trees` of outbreak.json, a line for each */
export function findGroveMistakes(trees: any): string[] {
	const Ranges: Record<string, [number, number]> = {count: [0, 150], reach: [15, 90], gap: [2, 15]};
	const found = Object.keys(trees ?? {}).filter(key => !(key in Ranges) && key !== 'height').map(key => `outbreak.home.trees：不認得「${key}」`);

	for (const [key, [least, most]] of Object.entries(Ranges)) {
		if (!(typeof trees?.[key] === 'number' && trees[key] >= least && trees[key] <= most)) {
			found.push(`outbreak.home.trees.${key}：${JSON.stringify(trees?.[key])} 要在 ${least}～${most}`);
		}
	}

	const {height} = trees ?? {};

	if (!(Array.isArray(height) && height.length === 2 && height[0] >= 2 && height[1] <= 25 && height[0] <= height[1])) {
		found.push('outbreak.home.trees.height：要寫 [最矮, 最高]，2～25 公尺');
	}

	return found;
}
