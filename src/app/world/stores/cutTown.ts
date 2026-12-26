import Tile from "~/app/objects/Tile";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {readVertex, Vertex} from "~/app/world/interiors/openBuilding";
import cutAway, {Side} from "~/lib/game/cutAway";
import {Footprint, getHouseFootprint, getOverlap, getSides, readFootprint, Rect, ShopSpot, toLocal} from "~/lib/game/shopPlacing";
import type {ShopBody} from "~/lib/game/shopKinds";
import {getHouseHeight, HouseDepth, HouseRecipes, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

// Makes room for a shop in the town that is there (#243): what stands inside its walls is cut out of the buildings and
// the townhouses, and the upper floors stay

/** Drawn with the map around them; everything else that stands where the shop is goes away */
const Staying: Tile3DInstanceType[] = ['wire', 'transmissionTower', 'windTurbine', 'towerCrane'];
/** More of a building than this under the shop: nothing worth keeping is left of it */
const Swallowed = 0.6;
/** A sign this near to a wall hangs on it, meters */
const SignGap = 0.6;
/** Half the width of a sign board, meters */
const SignReach = HouseWidth / 2;
const LiningColor = [0.7, 0.68, 0.64];
const isSign = (type: string): boolean => type.startsWith('shopSign');
const isHouse = (type: string): boolean => /^house\d+$/.test(type);

export interface PlacedShop extends ShopSpot {
	/** In tile coordinates of the tile it belongs to, like x and z */
	y: number;
	body: ShopBody;
	scale: number;
	tile: {x: number; z: number};
}

/** Whether the sign at the point hangs on a wall of the building */
export function isOnWall({walls}: Pick<Footprint, 'walls'>, x: number, z: number, gap: number): boolean {
	return walls.some(({ax, az, bx, bz}) => {
		const [ux, uz] = [bx - ax, bz - az];
		const t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)));

		return Math.hypot(x - ax - ux * t, z - az - uz * t) < gap;
	});
}

/** A townhouse with a shop in it, drawn on its own */
export interface CutHouse {
	type: Tile3DInstanceType;
	/** Mercator meters */
	x: number;
	y: number;
	z: number;
	scale: number;
	rotation: number;
	shops: PlacedShop[];
	/** What is left of it, see `cutHouse`: near and far */
	left?: Map<ModelSourceBuffers, {count: number; corners: Float32Array}>;
}

/** Numbers of one corner in what `cutHouse` gives back */
export const HouseCorner = 11;

const known: WeakMap<Tile, Map<string, Footprint>> = new WeakMap();

const getHouses = (tile: Tile): {type: Tile3DInstanceType; id: string; at: number[]}[] => Array.from(tile.instanceBuffers)
	.filter(([type]) => isHouse(type))
	.flatMap(([type, {rawLOD0}]) => Array.from({length: rawLOD0.length / 5}, (_, i) => {
		const at = Array.from(rawLOD0.subarray(i * 5, i * 5 + 5));

		return {type, at, id: `${type}:${at[0]}:${at[2]}`};
	}));

function getHouseFootprintOf(type: string, id: string, [x, y, z, scale, rotation]: number[]): Footprint {
	const height = getHouseHeight(HouseRecipes[+type.slice(5)]);

	return getHouseFootprint(id, x, y, z, rotation, HouseWidth * scale, HouseDepth * scale, height * scale);
}

/** All buildings of the tile, by their packed number, and its townhouses */
export function getFootprints(tile: Tile, scale: number): Footprint[] {
	let drawn = known.get(tile);

	if (!drawn) {
		drawn = new Map();

		for (const [id, [start, count]] of tile.buildingOffsetMap) {
			const footprint = readFootprint(String(id), tile.extrudedMesh.positions, start, count, scale);

			if (footprint) {
				drawn.set(footprint.id, footprint);
			}
		}

		known.set(tile, drawn);
	}

	return [...drawn.values(), ...getHouses(tile).map(({type, id, at}) => getHouseFootprintOf(type, id, at))];
}

/** The shop seen from another tile */
const moveTo = (shop: PlacedShop, tile: Tile): PlacedShop => ({
	...shop,
	x: shop.x + shop.tile.x - tile.position.x,
	z: shop.z + shop.tile.z - tile.position.z,
	tile: {x: tile.position.x, z: tile.position.z}
});

/** The shops that reach into a townhouse that was cut already */
export function getShopsIn(house: CutHouse, shops: PlacedShop[]): PlacedShop[] {
	const footprint = getHouseFootprintOf(house.type, '', [house.x, house.y, house.z, house.scale, house.rotation]);

	return shops.filter(shop => (
		getOverlap(footprint, {...getHouseRect(shop), x: shop.x + shop.tile.x, z: shop.z + shop.tile.z}) > 0
	));
}

const getHouseRect = (shop: PlacedShop): Rect => ({...shop, half: shop.body.half * shop.scale});

const getBox = (shop: PlacedShop): Side[] => [...getSides(getHouseRect(shop)), [0, -1, 0, shop.y + shop.body.top * shop.scale]];

/** The inside of the building around the shop, for where one can see past its roof and signs: like `cutHouse`, around the shop */
export function getLining({body, scale, rotation, y, street}: PlacedShop, whiteUV: ArrayLike<number>): Float32Array {
	if (street === null) {
		return new Float32Array(0);
	}

	const [half, wall, top, solid] = [body.half, body.wall, body.top, body.solid].map(value => value * scale);
	const front = Math.max(wall, street);
	const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
	const turn = (x: number, z: number): number[] => [fz * x + fx * z, -fx * x + fz * z];
	// Corners go round to the left as seen from the street
	const sides: {normal: number[]; corners: number[][]}[] = [
		{normal: [0, 0, 1], corners: [[-half, solid, wall], [half, solid, wall], [half, top, wall], [-half, top, wall]]},
		{normal: [1, 0, 0], corners: [[-half, 0, front], [-half, 0, wall], [-half, top, wall], [-half, top, front]]},
		{normal: [-1, 0, 0], corners: [[half, 0, wall], [half, 0, front], [half, top, front], [half, top, wall]]},
		{normal: [0, -1, 0], corners: [[-half, top, wall], [half, top, wall], [half, top, front], [-half, top, front]]}
	];

	return new Float32Array(sides.flatMap(({normal: [nx, ny, nz], corners}) => {
		const [tx, tz] = turn(nx, nz);

		return [0, 1, 2, 0, 2, 3].flatMap(i => {
			const [x, height, z] = corners[i];
			const [px, pz] = turn(x, z);

			return [px, y + height, pz, tx, ny, tz, ...LiningColor, whiteUV[0], whiteUV[1]];
		});
	}));
}

function cutBuilding(tile: Tile, id: number, shops: PlacedShop[]): Vertex[] {
	const [start, count] = tile.buildingOffsetMap.get(id);
	const source = Array.from({length: count}, (_, i) => readVertex(tile.extrudedMesh.data, start + i));
	const size = 12;
	let corners = new Float32Array(source.flatMap(v => [...v.position, ...v.uv, ...v.normal, ...v.color, v.textureId]));

	for (const shop of shops) {
		corners = cutAway(corners, size, getBox(shop));
	}

	return Array.from({length: corners.length / size}, (_, i) => {
		const c = Array.from(corners.subarray(i * size, (i + 1) * size));

		return {
			position: c.slice(0, 3), uv: c.slice(3, 5), normal: c.slice(5, 8), color: c.slice(8, 11).map(Math.round),
			textureId: Math.round(c[11]), localId: source[0].localId
		};
	});
}

/**
 * Makes room for the shops in one tile, whichever tile they belong to. The interiors have to be closed.
 * @param shops all that reach into the tile, also those it was cut for before
 * @returns the townhouses that have to be drawn on their own now
 */
export function cutTile(tile: Tile, scale: number, shops: PlacedShop[]): CutHouse[] {
	const local = shops.map(shop => moveTo(shop, tile));
	const cuts = new Map<number, Vertex[]>();
	const houses: CutHouse[] = [];
	const removed: Footprint[] = [];

	for (const footprint of getFootprints(tile, scale)) {
		if (footprint.id.startsWith('house')) {
			continue;
		}

		const id = Number(footprint.id);

		// Drawn by the next tile
		if (!tile.isBuildingVisible(id) && !tile.cutBuildings.has(id)) {
			continue;
		}

		if (local.some(s => s.swaps.includes(footprint.id) || getOverlap(footprint, s) > footprint.area * Swallowed)) {
			cuts.set(id, []);
			removed.push(footprint);
			continue;
		}

		const inside = local.filter(s => getOverlap(footprint, getHouseRect(s)) > 0);

		if (inside.length > 0) {
			cuts.set(id, cutBuilding(tile, id, inside));
		}
	}

	if (cuts.size > 0) {
		tile.cut(cuts);
	}

	const gone = new Set<string>();

	for (const {type, id, at} of getHouses(tile)) {
		const footprint = getHouseFootprintOf(type, id, at);
		const inside = local.filter(s => getOverlap(footprint, getHouseRect(s)) > 0);

		if (inside.length > 0) {
			const [x, y, z, houseScale, rotation] = at;

			gone.add(`${type}:${x}:${z}`);
			houses.push({
				type, x: x + tile.position.x, y, z: z + tile.position.z, scale: houseScale, rotation,
				shops: shops.filter((_, i) => inside.includes(local[i]))
			});
		}
	}

	tile.removeInstances((type, x, z) => {
		if (isHouse(type)) {
			return gone.has(`${type}:${x}:${z}`);
		}

		// Nothing is left for it to hang on
		if (isSign(type) && removed.some(footprint => isOnWall(footprint, x, z, SignGap * scale))) {
			return true;
		}

		return !Staying.includes(type) && local.some(shop => {
			const {across, along} = toLocal(shop, x, z);
			// The board of the house next door would hang before the shop
			const half = isSign(type) ? shop.half + SignReach * shop.scale : shop.half;

			// A pole may stand on the pavement before the shop
			return Math.abs(across) < half && along > shop.back &&
				along < (type === 'utilityPole' || type === 'trafficLight' ? shop.body.front * shop.scale : shop.edge);
		});
	});

	return houses;
}

/**
 * What is left of a townhouse, as triangles around its own place (y is the real height). Three numbers each for place,
 * normal and color, two for the picture. Kept until its model or its shops change
 */
export function cutHouse(house: CutHouse, model: ModelSourceBuffers): Float32Array {
	const known = house.left?.get(model);

	if (known?.count === house.shops.length) {
		return known.corners;
	}

	const [fx, fz] = [Math.sin(house.rotation), Math.cos(house.rotation)];
	const {position, normal, uv, color, indices} = model;
	const {scale} = house;
	let corners = new Float32Array(indices.length * HouseCorner);

	for (let i = 0; i < indices.length; i++) {
		const [from, to] = [indices[i] * 3, i * HouseCorner];
		const [x, y, z] = [position[from], position[from + 1], position[from + 2]];
		const [nx, nz] = [normal[from], normal[from + 2]];

		corners[to] = (fz * x + fx * z) * scale;
		corners[to + 1] = house.y + y * scale;
		corners[to + 2] = (-fx * x + fz * z) * scale;
		corners[to + 3] = fz * nx + fx * nz;
		corners[to + 4] = normal[from + 1];
		corners[to + 5] = -fx * nx + fz * nz;
		corners[to + 6] = color ? color[from] : 1;
		corners[to + 7] = color ? color[from + 1] : 1;
		corners[to + 8] = color ? color[from + 2] : 1;
		corners[to + 9] = uv[indices[i] * 2];
		corners[to + 10] = uv[indices[i] * 2 + 1];
	}

	for (const shop of house.shops) {
		corners = cutAway(corners, HouseCorner, getBox({
			...shop, x: shop.x + shop.tile.x - house.x, z: shop.z + shop.tile.z - house.z
		}));
	}

	house.left ??= new Map();
	house.left.set(model, {count: house.shops.length, corners});

	return corners;
}
