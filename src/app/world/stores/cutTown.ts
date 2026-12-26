import Tile from "~/app/objects/Tile";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {readVertex, Vertex} from "~/app/world/interiors/openBuilding";
import cutAway, {clip, Corner, fan, Side} from "~/lib/game/cutAway";
import {Footprint, getHouseFootprint, getOverlap, readFootprint, Rect, ShopSpot, toLocal} from "~/lib/game/shopPlacing";
import type {ShopBody} from "~/lib/game/shopKinds";
import {getHouseHeight, HouseDepth, HouseRecipes, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import {Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

// Makes room for a shop in the town that is there (#243): what stands inside its walls is cut out of the buildings and
// the townhouses, and the upper floors stay

/** Drawn with the map around them; everything else that stands where the shop is goes away */
const Staying: Tile3DInstanceType[] = ['wire', 'transmissionTower', 'windTurbine', 'towerCrane'];
/** More of a building than this under the shop: nothing worth keeping is left of it */
const Swallowed = 0.6;
const CeilingColor = [200, 196, 188];
const isHouse = (type: string): boolean => /^house\d+$/.test(type);

export interface PlacedShop extends ShopSpot {
	/** In tile coordinates of the tile it belongs to, like x and z */
	y: number;
	body: ShopBody;
	scale: number;
	tile: {x: number; z: number};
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
	/** What is left of it, see `cutHouse` */
	left?: {model: ModelSourceBuffers; count: number; corners: Float32Array};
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

function getBox(shop: PlacedShop): {around: Side[]; top: number} {
	const rect = getHouseRect(shop);

	return {
		around: [
			(p: Corner): number => rect.half - toLocal(rect, p[0], p[2]).across,
			(p: Corner): number => rect.half + toLocal(rect, p[0], p[2]).across,
			(p: Corner): number => toLocal(rect, p[0], p[2]).along - rect.back,
			(p: Corner): number => rect.edge - toLocal(rect, p[0], p[2]).along
		],
		top: shop.y + shop.body.top * shop.scale
	};
}

/** The floor above the hole, seen from below */
function getCeiling({roofs, high}: Footprint, shop: PlacedShop): Corner[] {
	const {around, top} = getBox(shop);
	const corners: Corner[] = [];

	for (let i = 0; high > top + 0.5 && i + 3 <= roofs.length; i += 3) {
		const [a, b, c] = roofs.slice(i, i + 3).map(([x, z]) => [x, top, z]);
		const faces = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
		const triangle = faces > 0 ? [a, c, b] : [a, b, c];

		corners.push(...fan(around.reduce<Corner[]>((polygon, side) => polygon.length ? clip(polygon, side) : polygon, triangle)));
	}

	return corners;
}

function cutBuilding(tile: Tile, id: number, footprint: Footprint, shops: PlacedShop[]): Vertex[] {
	const [start, count] = tile.buildingOffsetMap.get(id);
	const source = Array.from({length: count}, (_, i) => readVertex(tile.extrudedMesh.data, start + i));
	const {localId} = source[0];
	// The number of the vertex goes along as the texture and the building do: they are the same all over a triangle
	let corners: Corner[] = source.map(v => [...v.position, ...v.uv, ...v.normal, ...v.color, v.textureId]);

	for (const shop of shops) {
		const {around, top} = getBox(shop);

		corners = cutAway(corners, [...around, (p): number => top - p[1]]);
		corners.push(...getCeiling(footprint, shop).map(([x, y, z]) => (
			[x, y, z, x / 4, z / 4, 0, -1, 0, ...CeilingColor, ExtrudedTextures.FacadePlasterWall]
		)));
	}

	return corners.map(c => ({
		position: c.slice(0, 3), uv: c.slice(3, 5), normal: c.slice(5, 8), color: c.slice(8, 11).map(Math.round),
		textureId: Math.round(c[11]), localId
	}));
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
			continue;
		}

		const inside = local.filter(s => getOverlap(footprint, getHouseRect(s)) > 0);

		if (inside.length > 0) {
			cuts.set(id, cutBuilding(tile, id, footprint, inside));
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

		return !Staying.includes(type) && local.some(shop => {
			const {across, along} = toLocal(shop, x, z);

			// A pole may stand on the pavement before the shop
			return Math.abs(across) < shop.half && along > shop.back &&
				along < (type === 'utilityPole' ? shop.body.front * shop.scale : shop.edge);
		});
	});

	return houses;
}

/**
 * What is left of a townhouse, as triangles around its own place (y is the real height). Three numbers each for place,
 * normal and color, two for the picture. Kept until its model or its shops change
 */
export function cutHouse(house: CutHouse, model: ModelSourceBuffers): Float32Array {
	if (house.left?.model === model && house.left.count === house.shops.length) {
		return house.left.corners;
	}

	const [fx, fz] = [Math.sin(house.rotation), Math.cos(house.rotation)];
	const {position, normal, uv, color, indices} = model;
	const turn = (x: number, z: number): [number, number] => [fz * x + fx * z, -fx * x + fz * z];
	let corners: Corner[] = Array.from(indices, i => {
		const [x, z] = turn(position[i * 3] * house.scale, position[i * 3 + 2] * house.scale);
		const [nx, nz] = turn(normal[i * 3], normal[i * 3 + 2]);

		return [
			x, house.y + position[i * 3 + 1] * house.scale, z, nx, normal[i * 3 + 1], nz,
			...(color ? color.subarray(i * 3, i * 3 + 3) : [1, 1, 1]), uv[i * 2], uv[i * 2 + 1]
		];
	});
	const footprint = getHouseFootprintOf(house.type, '', [0, house.y, 0, house.scale, house.rotation]);

	for (const shop of house.shops) {
		const here = {...shop, x: shop.x + shop.tile.x - house.x, z: shop.z + shop.tile.z - house.z};
		const {around, top} = getBox(here);

		corners = cutAway(corners, [...around, (p): number => top - p[1]]);
		corners.push(...getCeiling(footprint, here).map(([x, y, z]) => [x, y, z, 0, -1, 0, 0.6, 0.6, 0.57, uv[0], uv[1]]));
	}

	house.left = {model, count: house.shops.length, corners: new Float32Array(corners.length * HouseCorner)};
	corners.forEach((corner, i) => house.left.corners.set(corner, i * HouseCorner));

	return house.left.corners;
}
