import '../../../partmoor/budget.js';
import System from "../System";
import SceneSystem from "./SceneSystem";
import TerrainSystem from "./TerrainSystem";
import {getShopFloor} from "./shopFloor";
import TileSystem from "./TileSystem";
import ControlsSystem from "./ControlsSystem";
import Tile from "../objects/Tile";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelManager, {ModelSourceBuffers} from "../objects/models/ModelManager";
import ModelPalette from "../objects/models/ModelPalette";
import {EntranceHalf, EntranceSteps, isStepTriangle} from "../../lib/game/entranceSteps";
import ModelLibrary from "../world/ModelLibrary";
import {
	CutHouse, cutHouse, cutTile, getCornerSize, getFootprints, getLining, getShopsIn, HouseCorner, isEmptyCut, isOutdated, PlacedShop, putCut, TileCut
} from "../world/stores/cutTown";
import Config from "~/app/Config";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import MathUtils from "~/lib/math/MathUtils";
import {getShopTile, readShopSites, ShopSite} from "~/lib/game/ownPlaces";
import {getShopModel, ShopKindName, ShopKinds, ShopOrder} from "~/lib/game/shopKinds";
import {findShopSpot, Rect, toLocal} from "~/lib/game/shopPlacing";
import {ShopFronts, ShopLook, ShutterWide} from "~/lib/game/story/town";
import {unpackRoads} from "~/lib/game/traffic";
import {HouseNearDistance} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// The buildings of shops, banks, stations ... where the map says there is one (#243): which one is in lib/game/shopKinds.ts,
// where it stands in lib/game/shopPlacing.ts. A tile gets all of its shops at once, when the camera comes near.
// Everything that takes long is a generator, worked off a few milliseconds in each frame (#635)

const MaxViewHeight = 600;
/** Metres from the camera to the edge of a tile */
const TileReach = 200;
/** Metres. Chairs and scooters around a shop are small */
const ThingReach = 120;
/** Seconds between looks at what is around */
const LookEvery = 0.5;
/** Milliseconds in each frame; a tenth of a slow one, up to the most */
const WorkTime = 4;
const WorkTimeMost = 8;
/** Corners and triangles that are copied in one step */
const CopyAtOnce = 2048;
const RetryAfter = 10000;
/** After the name of a model: the same one burnt. And how far a notice is before its shutter, metres */
const Burnt = ' burnt';
const NoticeOut = 0.065;
/** 估：一塊圖磚最多幾間，鬧區才不會畫不動 */
const MaxShops = 60;
/** No height of the ground is known up to this far from the middle of a shop on a slope: the models go 1 m into the ground */
const MaxSlope = 0.9;
/** Metres, of the ground plate all models stand on */
const PavementHeight = 0.11;
/** Metres before the numbers get so large that things shake */
const OriginReach = 1000;
/** `?stores` puts one of each kind into the buildings around the start of the game, to look at them all */
const ShowAll = new URLSearchParams(location.search).has('stores');
const ShowGap = 14;

interface Shop extends PlacedShop {
	model: string;
	kind: ShopKindName;
	/** Its number on the map */
	id: number;
	/** One cannot walk in through the shutter before its front (#1148) */
	isWalled?: boolean;
}

/** Where a shop has its front, in the world: the middle of its wall, looking along `rotation` */
export interface StoreFront {
	kind: ShopKindName;
	id: number;
	x: number;
	z: number;
	rotation: number;
	/** Map units: half its width, and how far out the front and the end of its pavement are */
	half: number;
	door: number;
	edge: number;
	scale: number;
}

/** Whether there was a place for it. Null while the ground there is not known */
type PutShop = (site: Pick<ShopSite, 'kind' | 'id'>, x: number, z: number) => Generator<void, boolean | null>;

/** What one walks into and stands on, in the coordinates of the tile */
interface ShopWalk {
	triangles: Float32Array;
	floors: Tile['shopFloors'];
}

/** What is ready to be put into a tile */
interface TileChange {
	cut: TileCut;
	/** What is left of the townhouses, to walk into */
	walls: Float32Array[];
	/** Of the new shops that belong to the tile */
	walks: ShopWalk[];
}

interface TileShops {
	shops: Shop[];
	houses: CutHouse[];
	isReady: boolean;
}

export default class StoreSystem extends System {
	private readonly sites: Map<string, ShopSite[]> = new Map();
	private readonly asked: Map<string, number> = new Map();
	private readonly models: Map<string, ModelSourceBuffers> = new Map();
	private readonly loading: Map<string, Promise<void>> = new Map();
	private readonly objects: Map<string, GenericInstancedObject> = new Map();
	private readonly tiles: Map<Tile, TileShops> = new Map();
	private readonly origin: {x: number; z: number} = {x: Infinity, z: Infinity};
	/** Scooters, stools ...: what has been asked for so far */
	private readonly things: Set<string> = new Set();
	private nearHouses: string = '';
	private isChanged: boolean = false;
	/** Shops that have found their place and their models, and wait for being built */
	private readonly planned: {tile: Tile; entry: TileShops; shops: Shop[]}[] = [];
	/** Built just now, see `stepOutOf` */
	private readonly entrances: Shop[] = [];
	/** Tiles that change at the end of the work, when the townhouses that take the place of theirs are drawn: no hole is seen */
	private readonly changes: Map<Tile, TileChange> = new Map();
	private readonly work: PartmoorBudget = Partmoor.createBudget({onError: (e: unknown) => console.error(e)});
	/** The next step of the work is a big one */
	private isBigStep: boolean = false;
	/** What has become of each shop, in the survival story (#1148). Null: as the map has them */
	public getLook: (id: number, kind: ShopKindName, model: string) => ShopLook | null = null;
	private looks: string = '';
	private looksWait: number = 0;
	private wait: number = 0;
	private thingsAt: {x: number; z: number} = {x: Infinity, z: Infinity};

	public postInit(): void {
	}

	/** Null while the answer is on its way */
	private getSites(tile: Tile): ShopSite[] | null {
		const corner = MathUtils.tile2degrees(tile.x + 0.5, tile.y + 0.5, 16);
		const key = getShopTile(corner.lat, corner.lon);

		if (!this.sites.has(key)) {
			if (Date.now() - (this.asked.get(key) ?? 0) > RetryAfter) {
				this.asked.set(key, Date.now());
				readShopSites(corner.lat, corner.lon)
					.then(({sites}) => this.sites.set(key, sites))
					.catch(e => console.warn('No shops for this part of the map', e));
			}

			return null;
		}

		return this.sites.get(key);
	}

	private load(name: string): Promise<void> {
		if (!this.loading.has(name)) {
			this.loading.set(name, (name.endsWith(Burnt) ? ModelManager.loadBurnt(name.slice(0, -Burnt.length)) : ModelManager.loadModel(name, 'mid'))
				.then(model => {
					this.models.set(name, model);
				})
				.catch(e => console.error(e)));
		}

		return this.loading.get(name);
	}

	/**
	 * The ground under the shop: as high as its highest point, so that no earth comes through the floor, but no more than
	 * `MaxSlope` over the lowest; never under the ground at the street, so that no earth covers its front (mapmoor#69). Null while not known
	 */
	private getGround(rect: Rect, tile: Tile, scale: number): number | null {
		const {terrainHeightProvider} = this.systemManager.getSystem(TerrainSystem);
		const heights: number[] = [];
		const front: number[] = [];

		for (const across of [-1, 0, 1]) {
			for (const along of [rect.back, (rect.back + rect.edge) / 2, rect.edge]) {
				const [fx, fz] = [Math.sin(rect.rotation), Math.cos(rect.rotation)];
				const height = terrainHeightProvider.getHeightGlobalInterpolated(
					tile.position.x + rect.x + fz * across * rect.half + fx * along,
					tile.position.z + rect.z - fx * across * rect.half + fz * along,
					true
				);

				if (height === null) {
					return null;
				}

				heights.push(height);

				if (along === rect.edge) {
					front.push(height);
				}
			}
		}

		return getShopFloor(heights, front, MaxSlope * scale);
	}

	/** Finds a spot for everything in the tile. Null while something is still missing for it */
	private *plan(tile: Tile): Generator<void, Shop[] | null> {
		const sites = this.getSites(tile);

		if (!sites) {
			return null;
		}

		const scale = MathUtils.getMercatorScaleFactorForTile(tile.x, tile.y, 16);
		const size = MathUtils.getTileSizeInMeters(16);
		const town = {buildings: yield* getFootprints(tile, scale), roads: unpackRoads(tile.roads ?? new Float32Array(0)), scale};
		const taken: Rect[] = this.getShops().map(shop => ({
			...shop, x: shop.x + shop.tile.x - tile.position.x, z: shop.z + shop.tile.z - tile.position.z
		}));
		const shops: Shop[] = [];
		const getGround = (spot: Rect): number | null => this.getGround(spot, tile, scale);

		const put: PutShop = function *(this: void, {kind, id}, x, z) {
			const spot = yield* findShopSpot(x, z, ShopKinds[kind], town, taken);
			const y = spot && getGround(spot);

			if (!spot) {
				return false;
			}

			if (y === null) {
				return null;
			}

			taken.push(spot);
			shops.push({
				...spot, y, scale, body: ShopKinds[kind].body, model: getShopModel(kind, id), kind, id,
				tile: {x: tile.position.x, z: tile.position.z}
			});

			return true;
		};

		const here = sites
			.map(site => {
				const at = MathUtils.degrees2meters(site.lat, site.lon);

				return {...site, x: at.x - tile.position.x, z: at.y - tile.position.z};
			})
			.filter(({x, z}) => x >= 0 && z >= 0 && x < size && z < size)
			.sort((a, b) => ShopOrder.indexOf(a.kind) - ShopOrder.indexOf(b.kind) || a.id - b.id)
			.slice(0, MaxShops);

		for (const site of here) {
			if ((yield* put(site, site.x, site.z)) === null) {
				return null;
			}

			yield;
		}

		if (ShowAll) {
			yield* this.showAll(tile, town.buildings.map(b => ({x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2})), put);
		}

		return shops;
	}

	private *showAll(tile: Tile, buildings: {x: number; z: number}[], put: PutShop): Generator<void> {
		const start = MathUtils.degrees2meters(Config.StartPosition.lat, Config.StartPosition.lon);
		const [x, z] = [start.x - tile.position.x, start.y - tile.position.z];
		const size = MathUtils.getTileSizeInMeters(16);

		if (x < 0 || z < 0 || x >= size || z >= size) {
			return;
		}

		const near = buildings.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
		const used: {x: number; z: number}[] = [];

		for (const kind of ShopOrder) {
			for (let id = 0; id < ShopKinds[kind].models.length; id++) {
				for (const at of near) {
					if (!used.some(u => Math.hypot(u.x - at.x, u.z - at.z) < ShowGap) && (yield* put({kind, id}, at.x, at.z))) {
						used.push(at);
						break;
					}
				}
			}
		}
	}

	/** The shops that stand within `reach` metres (#1148) */
	public getFronts(x: number, z: number, reach: number): StoreFront[] {
		return this.getShops()
			.map(({kind, id, x: px, z: pz, tile, rotation, half, body, edge, scale}) => (
				{kind, id, x: px + tile.x, z: pz + tile.z, rotation, half, door: body.front * scale, edge, scale}
			))
			.filter(front => Math.hypot(front.x - x, front.z - z) < reach * front.scale);
	}

	/** All of this kind on the part of the map that has been read (#1148) */
	public getSitesOf(kind: ShopKindName): {x: number; z: number}[] {
		return Array.from(this.sites.values()).flat().filter(site => site.kind === kind).map(({lat, lon}) => {
			const {x, y} = MathUtils.degrees2meters(lat, lon);

			return {x, z: y};
		});
	}

	/** Where the map has one of this kind within `reach` metres, with a building of its own or without; the nearest one, or null */
	public findNearSite(kind: ShopKindName, x: number, z: number, reach: number): {id: number; x: number; z: number} | null {
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		let found: {id: number; x: number; z: number} = null;
		let away = reach * scale;

		for (const site of Array.from(this.sites.values()).flat()) {
			if (site.kind !== kind) {
				continue;
			}

			const at = MathUtils.degrees2meters(site.lat, site.lon);
			const distance = Math.hypot(at.x - x, at.y - z);

			if (distance < away) {
				[found, away] = [{id: site.id, x: at.x, z: at.y}, distance];
			}
		}

		return found;
	}

	private getShops(): Shop[] {
		return Array.from(this.tiles.values()).flatMap(({shops}) => shops);
	}

	/**
	 * Works out how all shops that are there are cut into the buildings of a tile, if one of `added` reaches into it.
	 * The tile stays as it is until `putChange`
	 * @param walks of the shops that belong to the tile
	 */
	private *cutInto(tile: Tile, added: Shop[], walks: ShopWalk[] = []): Generator<void> {
		const isNear = ({x, z, edge, half, tile: from}: Shop): boolean => {
			const [localX, localZ] = [x + from.x - tile.position.x, z + from.z - tile.position.z];
			// Buildings stick out of their tile
			const margin = edge + half + 100;

			return localX > -margin && localZ > -margin &&
				localX < Config.TileSize + margin && localZ < Config.TileSize + margin;
		};

		if (!this.systemManager.getSystem(ControlsSystem).collision || !added.some(isNear)) {
			return;
		}

		const reach = this.getShops().filter(isNear);
		const scale = MathUtils.getMercatorScaleFactorForTile(tile.x, tile.y, 16);
		const cut = yield* cutTile(tile, scale, reach);
		const walls: Float32Array[] = [];

		for (const house of cut.houses) {
			walls.push(yield* this.getHouseWalls(tile, house));
		}

		if (tile.disposed) {
			return;
		}

		const entry = this.tiles.get(tile) ?? {shops: [], houses: [], isReady: false};

		this.tiles.set(tile, entry);

		for (const house of entry.houses) {
			house.shops = getShopsIn(house, reach);
		}

		// Most tiles around a new shop stay as they are
		if (!isEmptyCut(cut) || walks.length > 0) {
			// a change that waits already knew less shops: this one has all of it, but for what one walks into
			this.changes.set(tile, {cut, walls, walks: [...this.changes.get(tile)?.walks ?? [], ...walks]});
			this.isChanged = true;
		}
	}

	/** Changes the tile and tells the walking person's walls, in one go */
	private putChange(tile: Tile, {cut, walls, walks}: TileChange): void {
		this.systemManager.getSystem(ControlsSystem).collision.rebuild(tile, () => {
			putCut(tile, cut);
			tile.shopTriangles.push(...walls, ...walks.map(({triangles}) => triangles));
			tile.shopFloors.push(...walks.flatMap(({floors}) => floors));
		});
		this.tiles.get(tile).houses.push(...cut.houses);

		// A building drawn by this tile now may have been cut in the tile that drew it before
		for (const other of this.tiles.keys()) {
			if (other !== tile && !other.disposed) {
				other.forgetCuts(Array.from(tile.cutBuildings.keys()).filter(id => !other.isBuildingVisible(id)));
			}
		}
	}

	/** Each tile gets a frame of its own */
	private *putChanges(): Generator<void> {
		for (const [tile, change] of Array.from(this.changes)) {
			// the next tile has left a building to this one meanwhile
			while (!tile.disposed && isOutdated(tile, change.cut)) {
				yield* this.cutInto(tile, this.getShops());
				Object.assign(change, this.changes.get(tile));
			}

			yield* this.takeFrame();

			if (!tile.disposed) {
				this.putChange(tile, change);
			}

			this.changes.delete(tile);
			yield;
		}
	}

	/** What is left of a townhouse to walk into, in the coordinates of the tile */
	private *getHouseWalls(tile: Tile, house: CutHouse): Generator<void, Float32Array> {
		const corners = yield* cutHouse(house, this.getHouseModel(`${house.type}Mid`));
		const [offsetX, offsetZ] = [house.x - tile.position.x, house.z - tile.position.z];
		const triangles = new Float32Array(corners.length / HouseCorner * 3);

		for (let i = 0, from = 0; i < triangles.length; i += 3, from += HouseCorner) {
			triangles[i] = corners[from] + offsetX;
			triangles[i + 1] = corners[from + 1];
			triangles[i + 2] = corners[from + 2] + offsetZ;

			if (i % (CopyAtOnce * 3) === 0) {
				yield;
			}
		}

		return triangles;
	}

	private getHouseModel(name: string): ModelSourceBuffers {
		return this.systemManager.getSystem(SceneSystem).objects.instancedObjects.get(name).model;
	}

	/** The pavement is stepped onto, not walked into */
	private *getWalk({x, y, z, rotation, scale, model, half, back, edge}: Shop): Generator<void, ShopWalk> {
		const {position, indices} = this.models.get(model);
		const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
		const place = (px: number, pz: number): [number, number] => [x + fz * px + fx * pz, z - fx * px + fz * pz];
		const triangles: number[] = [];
		const floors: ShopWalk['floors'] = [];
		const isEntrance = model === 'metroEntrance';

		for (let i = 0; i < indices.length; i += 3) {
			const isHigh = [0, 1, 2].some(k => position[indices[i + k] * 3 + 1] > PavementHeight * 2);

			if (isHigh && !(isEntrance && isStepTriangle([0, 1, 2].map(k => position.subarray(indices[i + k] * 3, indices[i + k] * 3 + 3))))) {
				for (let k = i; k < i + 3; k++) {
					const from = indices[k] * 3;
					const px = position[from] * scale, pz = position[from + 2] * scale;

					triangles.push(x + fz * px + fx * pz, y + position[from + 1] * scale, z - fx * px + fz * pz);
				}
			}

			if (i % 768 === 0) {
				yield;
			}
		}

		const [a, b, c, d] = [place(-half, back), place(half, back), place(half, edge), place(-half, edge)];

		// ahead of the pavement: the first floor under the feet counts
		for (const step of isEntrance ? EntranceSteps : []) {
			const [e, f, g, h] = [
				place(-EntranceHalf * scale, step.back * scale), place(EntranceHalf * scale, step.back * scale),
				place(EntranceHalf * scale, step.front * scale), place(-EntranceHalf * scale, step.front * scale)
			];

			floors.push({floor: [[e, f, g], [e, g, h]], floorHeight: y + step.height * scale});
		}

		floors.push({floor: [[a, b, c], [a, c, d]], floorHeight: y + PavementHeight * scale});

		return {triangles: new Float32Array(triangles), floors};
	}

	private *look(): Generator<void> {
		const {x, y, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;
		const {terrainHeightProvider} = this.systemManager.getSystem(TerrainSystem);
		const ground = terrainHeightProvider.getHeightGlobalInterpolated(x, z, true);
		const all = Array.from(this.systemManager.getSystem(TileSystem).tiles.values()).filter(tile => tile.extrudedMesh);
		const current = new Set(all);

		for (const tile of this.tiles.keys()) {
			if (!current.has(tile)) {
				this.tiles.delete(tile);
				this.isChanged = true;
			}
		}

		const ready = this.getShops();

		for (const tile of all) {
			if (tile.disposed) {
				continue;
			}

			// A tile that came later, or one that draws a building again because the next one left
			const isNew = !this.tiles.has(tile) && ready.length > 0;
			const isBack = Array.from(tile.cutBuildings.keys()).some(id => tile.isBuildingVisible(id));

			if (isNew || isBack) {
				yield* this.cutInto(tile, ready);
			}
		}

		if (ground === null || y - ground > MaxViewHeight) {
			return;
		}

		const half = Config.TileSize / 2;
		const [next] = all
			.filter(tile => !tile.disposed && !this.tiles.get(tile)?.isReady)
			.map(tile => ({tile, away: Math.max(Math.abs(tile.position.x + half - x), Math.abs(tile.position.z + half - z)) - half}))
			.filter(({away}) => away < TileReach)
			.sort((a, b) => a.away - b.away);

		if (next) {
			yield* this.fill(next.tile);
		}
	}

	/** One tile at a time gets its shops, as soon as their models are there */
	private *fill(tile: Tile): Generator<void> {
		const shops = yield* this.plan(tile);

		if (!shops || tile.disposed) {
			return;
		}

		const entry = this.tiles.get(tile) ?? {shops: [], houses: [], isReady: false};

		entry.isReady = true;
		this.tiles.set(tile, entry);

		const names = Array.from(new Set(shops.map(shop => shop.model)));

		Promise.all(names.map(name => this.load(name)))
			.then(() => this.planned.push({tile, entry, shops: shops.filter(shop => this.models.has(shop.model))}))
			.catch(e => console.error(e));
	}

	/** Nothing of it is seen before the end */
	private *build(tile: Tile, entry: TileShops, shops: Shop[]): Generator<void> {
		const isGone = (): boolean => tile.disposed || this.tiles.get(tile) !== entry;
		const walks: ShopWalk[] = [];

		for (const shop of shops) {
			walks.push(yield* this.getWalk(shop));
		}

		if (isGone()) {
			return;
		}

		entry.shops = shops;
		this.isChanged = true;

		for (const other of Array.from(this.systemManager.getSystem(TileSystem).tiles.values())) {
			if (other.extrudedMesh && !isGone()) {
				yield* this.cutInto(other, shops, other === tile ? walks : []);
			}
		}

		this.entrances.push(...shops.filter(shop => shop.model === 'metroEntrance'));
	}

	/** Puts whoever stands where a shop is now onto the street before it */
	private stepOutOf({x, z, rotation, half, back, edge, tile}: Shop): void {
		const controls = this.systemManager.getSystem(ControlsSystem);
		const person = controls.walkState === 'walking' ? controls.personPosition : null;

		if (!person) {
			return;
		}

		const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
		const [dx, dz] = [person.x - tile.x - x, person.z - tile.z - z];
		const [across, along] = [dx * fz - dz * fx, dx * fx + dz * fz];

		if (Math.abs(across) < half && along > back && along < edge) {
			const out = edge + 1;

			controls.stepTo(tile.x + x + fx * out, tile.z + z + fz * out);
		}
	}

	private getObject(name: string, model: ModelSourceBuffers): GenericInstancedObject {
		if (!this.objects.has(name)) {
			const object = new GenericInstancedObject(model);

			this.objects.set(name, object);
			this.systemManager.getSystem(SceneSystem).addInstancedObject(name, object);
		}

		return this.objects.get(name);
	}

	private show(name: string, model: ModelSourceBuffers, instances: number[]): void {
		if (instances.length === 0 && !this.objects.has(name)) {
			return;
		}

		const object = this.getObject(name, model);

		object.position.set(this.origin.x, 0, this.origin.z);
		object.updateMatrix();
		object.updateMatrixWorld();
		object.placeInstances(instances);
	}

	/** The names of everything `getPieces` has ever given */
	private readonly pieces: Set<string> = new Set();

	/** What a shop is drawn of, each with its place in metres: in the story another model, and a shutter before it. Whatever is not loaded yet comes later */
	private getPieces(shop: Shop): [string, number, number, number][] {
		const look = this.getLook?.(shop.id, shop.kind, shop.model);

		if (!look) {
			return [[shop.model, 0, 0, 0]];
		}

		const end = look.isBurnt ? Burnt : '';
		const front = look.cover && ShopFronts[shop.kind];
		const pieces: [string, number, number, number][] = [[look.model + end, 0, 0, 0]];

		if (front) {
			const {out, floor, pieces: count} = front;
			const torn = shop.id % Math.max(1, count - 2) + 1;

			for (let i = 0; i < count; i++) {
				pieces.push([(look.cover === 'pried' && i === torn ? 'shopShutterPried' : 'shopShutter') + end, (i - (count - 1) / 2) * ShutterWide, floor, out]);
			}

			if (look.cover === 'shut') {
				pieces.push(['shopNotice', ShutterWide / 2 * (shop.id % 2 ? 1 : -1), floor, out + NoticeOut]);
			}
		}

		for (const [name] of pieces) {
			this.pieces.add(name);

			if (!this.models.has(name) && !this.loading.has(name)) {
				this.load(name).then(() => {
					this.looks = '';
				}).catch(e => console.error(e));
			}
		}

		// until the other one is there the shop stays as it was
		return this.models.has(pieces[0][0]) ? pieces : [[shop.model, 0, 0, 0]];
	}

	/** Shops that look different from before, drawn anew; a shutter that came down is a wall from then on */
	private updateLooks(): void {
		if (!this.getLook || !Number.isFinite(this.origin.x)) {
			return;
		}

		const shops = this.getShops().map(shop => ({shop, look: this.getLook(shop.id, shop.kind, shop.model)}));
		const looks = shops.map(({shop: {id}, look}) => `${id}${look?.model}${look?.cover}${look?.isBurnt}`).join();

		if (looks === this.looks) {
			return;
		}

		this.looks = looks;
		this.showShops();
		this.thingsAt.x = Infinity;

		for (const [tile, {shops: here}] of this.tiles) {
			const shut = shops.filter(({shop, look}) => here.includes(shop) && look?.cover && !shop.isWalled && ShopFronts[shop.kind]).map(({shop}) => shop);

			if (shut.length && !tile.disposed) {
				this.systemManager.getSystem(ControlsSystem).collision.rebuild(tile, () => tile.shopTriangles.push(...shut.map(StoreSystem.getShutterWall)));
				shut.forEach(shop => shop.isWalled = true);
			}
		}
	}

	private static getShutterWall({kind, x, y, z, scale, rotation}: Shop): Float32Array {
		const {out, pieces} = ShopFronts[kind];
		const half = pieces * ShutterWide / 2;
		const [fx, fz] = [Math.sin(rotation) * scale, Math.cos(rotation) * scale];
		const at = (px: number, py: number): number[] => [x + fz * px + fx * out, y + py * scale, z - fx * px + fz * out];
		const [a, b, c, d] = [at(-half, 0), at(half, 0), at(half, 2.6), at(-half, 2.6)];

		return new Float32Array([...a, ...b, ...c, ...a, ...c, ...d]);
	}

	private showShops(): void {
		const lists = new Map<string, number[]>(Array.from(this.models.keys(), name => [name, []]));

		for (const shop of this.getShops()) {
			const {x, y, z, scale, rotation, tile} = shop;

			for (const [name, px, py, pz] of this.getPieces(shop)) {
				const [fx, fz] = [Math.sin(rotation) * scale, Math.cos(rotation) * scale];

				lists.get(name)?.push(
					x + tile.x + fz * px + fx * pz - this.origin.x, y + py * scale, z + tile.z - fx * px + fz * pz - this.origin.z, scale, rotation
				);
			}
		}

		for (const [name, instances] of lists) {
			if (ShopNames.has(name) || this.pieces.has(name)) {
				this.show(`shop_${name}`, this.models.get(name), instances);
			}
		}
	}

	/** Scooters, stools, tables and benches stand where the models want them */
	private showThings(x: number, z: number): void {
		const lists = new Map<string, number[]>();

		for (const shop of this.getShops()) {
			const [worldX, worldZ] = [shop.x + shop.tile.x, shop.z + shop.tile.z];

			// whoever shut it took the chairs in
			if (Math.hypot(worldX - x, worldZ - z) > ThingReach * shop.scale || this.getLook?.(shop.id, shop.kind, shop.model)?.cover) {
				continue;
			}

			for (const [name, places] of Object.entries(ModelLibrary.getSockets(shop.model))) {
				const list = lists.get(name) ?? [];
				const [fx, fz] = [Math.sin(shop.rotation) * shop.scale, Math.cos(shop.rotation) * shop.scale];

				for (const [px, py, pz, turn = 0] of places) {
					list.push(
						worldX + fz * px + fx * pz - this.origin.x, shop.y + py * shop.scale, worldZ - fx * px + fz * pz - this.origin.z,
						shop.scale, shop.rotation + turn * Math.PI / 180
					);
				}

				lists.set(name, list);
			}
		}

		for (const name of new Set([...Array.from(lists.keys()), ...Array.from(this.things)])) {
			this.things.add(name);

			if (this.models.has(name)) {
				this.show(`shop_thing_${name}`, this.models.get(name), lists.get(name) ?? []);
			} else {
				// looked at again when it is there
				this.load(name).then(() => {
					this.thingsAt.x = Infinity;
				});
			}
		}
	}

	/** The townhouses with a shop in them and the linings of the holes, all in one: each is cut differently. Null without any */
	private *joinHouses(houses: {house: CutHouse; model: string}[], shops: Shop[]): Generator<void, ModelSourceBuffers | null> {
		const white = ModelPalette.getUVs(new Float32Array([1, 1, 1]));
		const pieces: {x: number; y: number; z: number; corners: Float32Array; size: number}[] = [];

		for (const {house, model} of houses) {
			const buffers = this.getHouseModel(model);

			pieces.push({x: house.x, y: house.y, z: house.z, corners: yield* cutHouse(house, buffers), size: getCornerSize(buffers)});
		}

		for (const shop of shops) {
			pieces.push({x: shop.x + shop.tile.x, y: shop.y, z: shop.z + shop.tile.z, corners: getLining(shop, white), size: HouseCorner});
			yield;
		}

		const count = pieces.reduce((sum, piece) => sum + piece.corners.length / piece.size, 0);

		if (count === 0) {
			return null;
		}

		// large ones, with a step for each
		yield;
		const position = new Float32Array(count * 3);
		yield;
		const normal = new Float32Array(count * 3);
		yield;
		const color = new Float32Array(count * 3);
		yield;
		const uv = new Float32Array(count * 2);
		const indices = new Uint32Array(count);
		yield;
		const model: ModelSourceBuffers = {position, normal, color, uv, indices, boundingBox: new AABB3D()};

		if (pieces.some(({size}) => size > HouseCorner)) {
			model.surface = {uv: new Float32Array(count * 2), mask: new Float32Array(count)};
		}
		let at = 0;

		for (const {corners: piece, size, x, y, z} of pieces) {
			const [offsetX, offsetZ] = [x - this.origin.x, z - this.origin.z];

			model.boundingBox.includePoint(new Vec3(offsetX, y, offsetZ));

			for (let from = 0; from < piece.length; from += size, at++) {
				const to = at * 3;

				position[to] = piece[from] + offsetX;
				position[to + 1] = piece[from + 1];
				position[to + 2] = piece[from + 2] + offsetZ;
				normal[to] = piece[from + 3];
				normal[to + 1] = piece[from + 4];
				normal[to + 2] = piece[from + 5];
				color[to] = piece[from + 6];
				color[to + 1] = piece[from + 7];
				color[to + 2] = piece[from + 8];
				uv[at * 2] = piece[from + 9];
				uv[at * 2 + 1] = piece[from + 10];
				indices[at] = at;

				if (size > HouseCorner) {
					model.surface.uv[at * 2] = piece[from + 11];
					model.surface.uv[at * 2 + 1] = piece[from + 12];
					model.surface.mask[at] = piece[from + 13];
				}

				if (at % CopyAtOnce === 0) {
					yield;
				}
			}
		}

		// The houses are bigger than their places
		model.boundingBox.min = new Vec3(model.boundingBox.min.x - 20, model.boundingBox.min.y - 20, model.boundingBox.min.z - 20);
		model.boundingBox.max = new Vec3(model.boundingBox.max.x + 20, model.boundingBox.max.y + 30, model.boundingBox.max.z + 20);

		return model;
	}

	private showHouses(name: string, model: ModelSourceBuffers | null): void {
		if (!model) {
			this.objects.get(name)?.setInstancesInterleavedBuffer(new Float32Array(0));
			return;
		}

		this.getObject(name, model).setModel(model);
		this.show(name, model, [0, 0, 0, 1, 0]);
	}

	/** The detailed townhouses have many thousands of triangles each: only near ones are drawn with them, as SceneSystem does */
	private isNear(house: CutHouse): boolean {
		const {nearReach, objects: {camera: {position: {x, z}}}} = this.systemManager.getSystem(SceneSystem);

		return Math.hypot(house.x - x, house.z - z) < HouseNearDistance * nearReach * house.scale;
	}

	/** Gives back what puts the new houses in the place of the old ones, null when they are still right */
	private *prepareHouses(): Generator<void, (() => void) | null> {
		const all = Array.from(this.tiles.values()).flatMap(entry => entry.houses)
			.concat(Array.from(this.changes.values()).flatMap(({cut}) => cut.houses))
			.map(house => ({house, isNear: this.isNear(house)}));
		const near = all.filter(({isNear}) => isNear).map(({house}) => ({house, model: house.type}));
		// also changes when the detailed ones have been downloaded
		const key = near.map(({house, model}) => `${house.x},${house.z},${this.getHouseModel(model).indices.length}`).join();

		if (!this.isChanged && key === this.nearHouses) {
			return null;
		}

		const nearModel = yield* this.joinHouses(near, []);
		// The shadow is that of the simple one, as for the townhouses without a shop
		const shadowModel = yield* this.joinHouses(near.map(({house}) => ({house, model: `${house.type}Mid`})), []);
		const farModel = yield* this.joinHouses(
			all.filter(({isNear}) => !isNear).map(({house}) => ({house, model: `${house.type}Mid`})), this.getShops()
		);

		return () => {
			this.nearHouses = key;
			this.showHouses('shop_houses_near', nearModel);

			if (nearModel) {
				this.objects.get('shop_houses_near').shadowModel = shadowModel;
			}

			this.showHouses('shop_houses_far', farModel);
		};
	}

	/** What comes next is one big step and gets a frame of its own */
	private *takeFrame(): Generator<void> {
		this.isBigStep = true;
		yield;
	}

	/** One look around and all that comes of it */
	private *refresh(): Generator<void> {
		yield* this.look();

		while (this.planned.length > 0) {
			const {tile, entry, shops} = this.planned.shift();

			yield* this.build(tile, entry, shops);
		}

		if (this.tiles.size === 0 && !this.isChanged) {
			return;
		}

		const {x, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;

		if (Math.max(Math.abs(x - this.origin.x), Math.abs(z - this.origin.z)) > OriginReach) {
			Object.assign(this.origin, {x: Math.round(x), z: Math.round(z)});
			this.isChanged = true;
		}

		const putHouses = yield* this.prepareHouses();

		if (putHouses || this.isChanged) {
			yield* this.takeFrame();
		}

		// the new houses first, the same triangles twice for a moment: then the tiles lose theirs
		putHouses?.();

		if (this.isChanged) {
			this.showShops();
		}

		if (this.isChanged || Math.hypot(x - this.thingsAt.x, z - this.thingsAt.z) > ThingReach / 8) {
			Object.assign(this.thingsAt, {x, z});
			this.showThings(x, z);
		}

		this.isChanged = false;
		yield* this.putChanges();

		// an entrance that appeared around the walking person must not keep them (#537)
		for (const shop of this.entrances.splice(0)) {
			this.stepOutOf(shop);
		}
	}

	public update(deltaTime: number): void {
		this.wait -= deltaTime || 0;
		this.looksWait -= deltaTime || 0;

		// not with the work: that can go on for long, and the day goes on meanwhile
		if (this.looksWait <= 0) {
			this.looksWait = LookEvery;
			this.updateLooks();
		}

		if (this.wait <= 0 && this.work.size === 0) {
			this.wait = LookEvery;
			this.work.add(() => this.refresh());
		}

		const until = performance.now() + Math.max(WorkTime, Math.min((deltaTime || 0) * 100, WorkTimeMost));
		const isAlone = this.isBigStep;

		this.isBigStep = false;

		while (this.work.size > 0 && performance.now() < until) {
			this.work.run(0);

			if (isAlone || this.isBigStep) {
				break;
			}
		}
	}
}

const ShopNames = new Set<string>(ShopOrder.flatMap(kind => ShopKinds[kind].models));
