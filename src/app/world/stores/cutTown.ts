import Tile from "~/app/objects/Tile";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import {readVertex, Vertex} from "~/app/world/interiors/openBuilding";
import cutAway, {Side} from "~/lib/game/cutAway";
import {Footprint, getHouseFootprint, getOverlap, getSides, readFootprint, Rect, ShopSpot, toLocal} from "~/lib/game/shopPlacing";
import type {ShopBody} from "~/lib/game/shopKinds";
import {getHouseHeight, HouseDepth, HouseRecipes, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {InstanceStructureSchemas, Tile3DInstanceLODConfig, Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import type {Tile3DBuffersExtruded} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";

// Makes room for a shop in the town that is there (#243): what stands inside its walls is cut out of the buildings and
// the townhouses, and the upper floors stay. All of it is work for many frames (#635): the generators give way after every
// little piece, and `TileCut` is put into the tile in one go

/** Drawn with the map around them; everything else that stands where the shop is goes away */
/** On the pavement before a shop these may stay */
const Standing: Tile3DInstanceType[] = ['utilityPole', 'plainPole', 'plainPoleTransformer', 'trafficLight'];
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
/** And of a model with a shared surface: then the pair of its UV and its mask (surfaces/surfaceRoutes.ts) */
export const SurfaceCorner = HouseCorner + 3;
export const getCornerSize = ({surface}: ModelSourceBuffers): number => surface ? SurfaceCorner : HouseCorner;
/** So many triangles are cut in one step */
const ChunkTriangles = 128;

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

/** All buildings that are drawn with the tile, by their packed number */
function *getDrawnFootprints(tile: Tile, scale: number): Generator<void, Map<string, Footprint>> {
	let drawn = known.get(tile);

	if (!drawn) {
		// the tile may go away meanwhile
		const {positions} = tile.extrudedMesh;

		drawn = new Map();

		for (const [id, [start, count]] of tile.buildingOffsetMap) {
			const footprint = readFootprint(String(id), positions, start, count, scale);

			if (footprint) {
				drawn.set(footprint.id, footprint);
			}

			yield;
		}

		known.set(tile, drawn);
	}

	return drawn;
}

/** All buildings of the tile, by their packed number, and its townhouses */
export function *getFootprints(tile: Tile, scale: number): Generator<void, Footprint[]> {
	const drawn = yield* getDrawnFootprints(tile, scale);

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

/** Cuts a heap of triangles a few at a time */
function *cutInSteps(
	triangles: number, size: number, read: (corner: number, into: Float32Array, at: number) => void, boxes: Side[][]
): Generator<void, Float32Array> {
	const pieces: Float32Array[] = [];
	let length = 0;

	for (let from = 0; from < triangles; from += ChunkTriangles) {
		const count = Math.min(ChunkTriangles, triangles - from) * 3;
		let corners = new Float32Array(count * size);

		for (let i = 0; i < count; i++) {
			read(from * 3 + i, corners, i * size);
		}

		for (const box of boxes) {
			corners = cutAway(corners, size, box);
		}

		pieces.push(corners);
		length += corners.length;
		yield;
	}

	const all = new Float32Array(length);
	let at = 0;

	for (const piece of pieces) {
		all.set(piece, at);
		at += piece.length;
	}

	return all;
}

function *cutBuilding(data: Tile3DBuffersExtruded, start: number, count: number, shops: PlacedShop[]): Generator<void, Vertex[]> {
	const size = 12;
	const {localId} = readVertex(data, start);
	const corners = yield* cutInSteps(Math.floor(count / 3), size, (corner, into, at) => {
		const v = readVertex(data, start + corner);

		into.set(v.position, at);
		into.set(v.uv, at + 3);
		into.set(v.normal, at + 5);
		into.set(v.color, at + 8);
		into[at + 11] = v.textureId;
	}, shops.map(getBox));
	const vertices: Vertex[] = [];

	for (let i = 0; i < corners.length; i += size) {
		const c = Array.from(corners.subarray(i, i + size));

		vertices.push({
			position: c.slice(0, 3), uv: c.slice(3, 5), normal: c.slice(5, 8), color: c.slice(8, 11).map(Math.round),
			textureId: Math.round(c[11]), localId
		});

		if (i % (size * ChunkTriangles) === 0) {
			yield;
		}
	}

	return vertices;
}

/** What has to change in a tile to make room for the shops in it */
export interface TileCut {
	/** What is left of the buildings that are cut anew */
	buildings: Map<number, Vertex[]>;
	/** How often each of them is cut, see `cutBefore` */
	times: Map<number, number>;
	/** Buildings in the way that are drawn by the next tile, as long as that one is there */
	elsewhere: number[];
	/** The townhouses that have to be drawn on their own now */
	houses: CutHouse[];
	/** What goes away of townhouses and street things, by kind: their places as `getPlace` writes them */
	gone: Map<Tile3DInstanceType, Set<string>>;
}

/** By how many shops a building was cut the last time, so that it is not done again for a shop next door */
const cutBefore: WeakMap<Tile, Map<number, number>> = new WeakMap();
const getPlace = (x: number, z: number): string => `${x}:${z}`;

/** Whether they can touch at all: most do not */
function isClose({minX, maxX, minZ, maxZ}: Footprint, {x, z, half, back, edge}: Rect): boolean {
	const reach = Math.hypot(half, Math.max(edge, -back));

	return minX < x + reach && maxX > x - reach && minZ < z + reach && maxZ > z - reach;
}

/** Whether nothing has to be done */
export const isEmptyCut = ({buildings, gone}: TileCut): boolean => buildings.size === 0 && gone.size === 0;

/**
 * Makes room for the shops in one tile, whichever tile they belong to. Changes nothing yet, see `putCut`
 * @param shops all that reach into the tile, also those it was cut for before
 */
export function *cutTile(tile: Tile, scale: number, shops: PlacedShop[]): Generator<void, TileCut> {
	const {data} = tile.extrudedMesh;
	const local = shops.map(shop => moveTo(shop, tile));
	const cut: TileCut = {buildings: new Map(), times: new Map(), elsewhere: [], houses: [], gone: new Map()};
	const removed: Footprint[] = [];

	for (const footprint of (yield* getDrawnFootprints(tile, scale)).values()) {
		yield;

		const id = Number(footprint.id);
		const close = local.filter(s => s.swaps.includes(footprint.id) || isClose(footprint, s));
		const isSwallowed = close.some(s => s.swaps.includes(footprint.id) || getOverlap(footprint, s) > footprint.area * Swallowed);
		const inside = isSwallowed ? [] : close.filter(s => getOverlap(footprint, getHouseRect(s)) > 0);

		if (!isSwallowed && inside.length === 0) {
			continue;
		}

		if (!tile.isDrawnHere(id)) {
			cut.elsewhere.push(id);
			continue;
		}

		if (isSwallowed) {
			removed.push(footprint);
		}

		// a swallowed one is cut by no shop: nothing of it is left
		if (tile.cutBuildings.has(id) && !tile.isBuildingVisible(id) && cutBefore.get(tile)?.get(id) === inside.length) {
			continue;
		}

		const [start, count] = tile.buildingOffsetMap.get(id);

		cut.times.set(id, inside.length);
		cut.buildings.set(id, isSwallowed ? [] : yield* cutBuilding(data, start, count, inside));
	}

	const remove = (type: Tile3DInstanceType, x: number, z: number): void => {
		cut.gone.set(type, (cut.gone.get(type) ?? new Set()).add(getPlace(x, z)));
	};

	for (const {type, id, at} of getHouses(tile)) {
		const footprint = getHouseFootprintOf(type, id, at);
		const inside = local.filter(s => isClose(footprint, s) && getOverlap(footprint, getHouseRect(s)) > 0);

		if (inside.length > 0) {
			const [x, y, z, houseScale, rotation] = at;

			remove(type, x, z);
			cut.houses.push({
				type, x: x + tile.position.x, y, z: z + tile.position.z, scale: houseScale, rotation,
				shops: shops.filter((_, i) => inside.includes(local[i]))
			});
		}

		yield;
	}

	const isGone = (type: Tile3DInstanceType, x: number, z: number): boolean => {
		// Nothing is left for it to hang on
		if (isSign(type) && removed.some(footprint => isOnWall(footprint, x, z, SignGap * scale))) {
			return true;
		}

		return local.some(shop => {
			const {across, along} = toLocal(shop, x, z);
			// The board of the house next door would hang before the shop
			const half = isSign(type) ? shop.half + SignReach * shop.scale : shop.half;

			// A pole may stand on the pavement before the shop
			return Math.abs(across) < half && along > shop.back &&
				along < (Standing.includes(type) ? shop.body.front * shop.scale : shop.edge);
		});
	};

	for (const [type, {rawLOD0, rawLOD1}] of tile.instanceBuffers) {
		if (isHouse(type) || Staying.includes(type)) {
			continue;
		}

		const size = InstanceStructureSchemas[Tile3DInstanceLODConfig[type].structure].componentsPerInstance;

		for (const raw of [rawLOD0, rawLOD1]) {
			for (let i = 0; i < raw.length; i += size) {
				if (isGone(type, raw[i], raw[i + 2])) {
					remove(type, raw[i], raw[i + 2]);
				}

				if (i % (size * 32) === 0) {
					yield;
				}
			}
		}
	}

	return cut;
}

/** Whether another tile has left buildings to this one since the cut was made, which does not know them */
export const isOutdated = (tile: Tile, {elsewhere}: TileCut): boolean => elsewhere.some(id => tile.isDrawnHere(id));

/** Changes the tile. The interiors of what is cut have to be taken away after that */
export function putCut(tile: Tile, {buildings, times, gone}: TileCut): void {
	const here = new Map(Array.from(buildings).filter(([id]) => tile.isDrawnHere(id)));

	if (here.size > 0) {
		tile.cut(here);
	}

	if (!cutBefore.has(tile)) {
		cutBefore.set(tile, new Map());
	}

	for (const id of here.keys()) {
		cutBefore.get(tile).set(id, times.get(id));
	}

	if (gone.size > 0) {
		tile.removeInstances(new Map(Array.from(gone, ([type, places]) => (
			[type, (x: number, z: number): boolean => places.has(getPlace(x, z))]
		))));
	}
}

/**
 * What is left of a townhouse, as triangles around its own place (y is the real height). Three numbers each for place,
 * normal and color, two for the picture (`getCornerSize` in all). Kept until its model or its shops change
 */
export function *cutHouse(house: CutHouse, model: ModelSourceBuffers): Generator<void, Float32Array> {
	const known = house.left?.get(model);

	if (known?.count === house.shops.length) {
		return known.corners;
	}

	const [fx, fz] = [Math.sin(house.rotation), Math.cos(house.rotation)];
	const {position, normal, uv, color, indices, surface} = model;
	const {scale, shops} = house;
	const corners = yield* cutInSteps(indices.length / 3, getCornerSize(model), (corner, into, to) => {
		const index = indices[corner];
		const from = index * 3;
		const x = position[from], y = position[from + 1], z = position[from + 2];
		const nx = normal[from], nz = normal[from + 2];

		into[to] = (fz * x + fx * z) * scale;
		into[to + 1] = house.y + y * scale;
		into[to + 2] = (-fx * x + fz * z) * scale;
		into[to + 3] = fz * nx + fx * nz;
		into[to + 4] = normal[from + 1];
		into[to + 5] = -fx * nx + fz * nz;
		into[to + 6] = color ? color[from] : 1;
		into[to + 7] = color ? color[from + 1] : 1;
		into[to + 8] = color ? color[from + 2] : 1;
		into[to + 9] = uv[index * 2];
		into[to + 10] = uv[index * 2 + 1];

		if (surface) {
			into[to + 11] = surface.uv[index * 2];
			into[to + 12] = surface.uv[index * 2 + 1];
			into[to + 13] = surface.mask[index];
		}
	}, shops.map(shop => getBox({...shop, x: shop.x + shop.tile.x - house.x, z: shop.z + shop.tile.z - house.z})));

	house.left ??= new Map();
	house.left.set(model, {count: shops.length, corners});

	return corners;
}
