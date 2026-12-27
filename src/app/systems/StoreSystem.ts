import System from "../System";
import SceneSystem from "./SceneSystem";
import TerrainSystem from "./TerrainSystem";
import TileSystem from "./TileSystem";
import ControlsSystem from "./ControlsSystem";
import Tile from "../objects/Tile";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelManager, {ModelSourceBuffers} from "../objects/models/ModelManager";
import ModelPalette from "../objects/models/ModelPalette";
import {EntranceHalf, EntranceSteps, isStepTriangle} from "../../lib/game/entranceSteps";
import ModelLibrary from "../world/ModelLibrary";
import createPacer from "../world/pacer";
import {CutHouse, cutHouse, cutTile, getFootprints, getLining, getShopsIn, HouseCorner, PlacedShop} from "../world/stores/cutTown";
import Config from "~/app/Config";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import MathUtils from "~/lib/math/MathUtils";
import {getShopTile, readShopSites, ShopSite} from "~/lib/game/ownPlaces";
import {getShopModel, ShopKinds, ShopOrder} from "~/lib/game/shopKinds";
import placeShop, {Rect, toLocal} from "~/lib/game/shopPlacing";
import {unpackRoads} from "~/lib/game/traffic";
import {HouseNearDistance} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

// The buildings of shops, banks, stations ... where the map says there is one (#243): which one is in lib/game/shopKinds.ts,
// where it stands in lib/game/shopPlacing.ts. A tile gets all of its shops at once, when the camera comes near

const MaxViewHeight = 600;
/** Metres from the camera to the edge of a tile */
const TileReach = 200;
/** Metres. Chairs and scooters around a shop are small */
const ThingReach = 120;
/** Seconds between looks at what is around */
const LookEvery = 0.5;
const RetryAfter = 10000;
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
	private isBuilding: Promise<void> = null;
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
			this.loading.set(name, ModelManager.loadModel(name, 'mid')
				.then(model => {
					this.models.set(name, model);
				})
				.catch(e => console.error(e)));
		}

		return this.loading.get(name);
	}

	/** The ground under the shop: as high as its highest point, so that no earth comes through the floor. Null while not known */
	private getGround(rect: Rect, tile: Tile, scale: number): number | null {
		const {terrainHeightProvider} = this.systemManager.getSystem(TerrainSystem);
		const heights: number[] = [];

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
			}
		}

		return Math.min(Math.max(...heights), Math.min(...heights) + MaxSlope * scale);
	}

	/** Finds a spot for everything in the tile. Null while something is still missing for it */
	private plan(tile: Tile): Shop[] | null {
		const sites = this.getSites(tile);

		if (!sites) {
			return null;
		}

		const scale = MathUtils.getMercatorScaleFactorForTile(tile.x, tile.y, 16);
		const size = MathUtils.getTileSizeInMeters(16);
		const town = {buildings: getFootprints(tile, scale), roads: unpackRoads(tile.roads ?? new Float32Array(0)), scale};
		const taken: Rect[] = this.getShops().map(shop => ({
			...shop, x: shop.x + shop.tile.x - tile.position.x, z: shop.z + shop.tile.z - tile.position.z
		}));
		const shops: Shop[] = [];

		const put = ({kind, id, tags}: Pick<ShopSite, 'kind' | 'id' | 'tags'>, x: number, z: number): boolean | null => {
			const spot = placeShop(x, z, ShopKinds[kind], town, taken);
			const y = spot && this.getGround(spot, tile, scale);

			if (!spot) {
				return false;
			}

			if (y === null) {
				return null;
			}

			taken.push(spot);
			shops.push({
				...spot, y, scale, body: ShopKinds[kind].body, model: getShopModel(kind, id),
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
			if (put(site, site.x, site.z) === null) {
				return null;
			}
		}

		if (ShowAll) {
			this.showAll(tile, town.buildings.map(b => ({x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2})), put);
		}

		return shops;
	}

	private showAll(
		tile: Tile, buildings: {x: number; z: number}[],
		put: (site: Pick<ShopSite, 'kind' | 'id' | 'tags'>, x: number, z: number) => boolean | null
	): void {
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
				const spot = near.find(at => (
					!used.some(u => Math.hypot(u.x - at.x, u.z - at.z) < ShowGap) && put({kind, id, tags: {}}, at.x, at.z)
				));

				if (spot) {
					used.push(spot);
				}
			}
		}
	}

	private getShops(): Shop[] {
		return Array.from(this.tiles.values()).flatMap(({shops}) => shops);
	}

	/** Cuts all shops that are there into the buildings of a tile, if one of `added` reaches into it, and tells the walking person's walls */
	private cutInto(tile: Tile, added: Shop[]): boolean {
		const isNear = ({x, z, edge, half, tile: from}: Shop): boolean => {
			const [localX, localZ] = [x + from.x - tile.position.x, z + from.z - tile.position.z];
			// Buildings stick out of their tile
			const margin = edge + half + 100;

			return localX > -margin && localZ > -margin &&
				localX < Config.TileSize + margin && localZ < Config.TileSize + margin;
		};

		if (!this.systemManager.getSystem(ControlsSystem).collision || !added.some(isNear)) {
			return false;
		}

		const reach = this.getShops().filter(isNear);

		const scale = MathUtils.getMercatorScaleFactorForTile(tile.x, tile.y, 16);
		const {collision, personPosition} = this.systemManager.getSystem(ControlsSystem);
		const {terrainHeightProvider} = this.systemManager.getSystem(TerrainSystem);
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera.position;
		const {x, z} = personPosition ?? camera;

		const houses: CutHouse[] = [];

		collision.rebuild(
			tile, () => houses.push(...this.cutTown(tile, scale, reach)),
			x, z, (px, pz) => terrainHeightProvider.getHeightGlobalInterpolated(px, pz, true)
		);
		const entry = this.tiles.get(tile) ?? {shops: [], houses: [], isReady: false};

		this.tiles.set(tile, entry);

		for (const house of entry.houses) {
			house.shops = getShopsIn(house, reach);
		}

		entry.houses.push(...houses);

		// A building drawn by this tile now may have been cut in the tile that drew it before
		for (const other of this.tiles.keys()) {
			if (other !== tile) {
				other.forgetCuts(Array.from(tile.cutBuildings.keys()).filter(id => !other.isBuildingVisible(id)));
			}
		}

		return true;
	}

	/** What is walked into afterwards is there when this is done */
	private cutTown(tile: Tile, scale: number, shops: Shop[]): CutHouse[] {
		const houses = cutTile(tile, scale, shops);

		for (const house of houses) {
			const corners = cutHouse({...house}, this.getHouseModel(`${house.type}Mid`));
			const [offsetX, offsetZ] = [house.x - tile.position.x, house.z - tile.position.z];
			const triangles = new Float32Array(corners.length / HouseCorner * 3);

			for (let i = 0; i < triangles.length; i += 3) {
				const from = i / 3 * HouseCorner;

				triangles.set([corners[from] + offsetX, corners[from + 1], corners[from + 2] + offsetZ], i);
			}

			tile.shopTriangles.push(triangles);
		}

		return houses;
	}

	private getHouseModel(name: string): ModelSourceBuffers {
		return this.systemManager.getSystem(SceneSystem).objects.instancedObjects.get(name).model;
	}

	/** What one walks into and stands on, in the coordinates of the tile. The pavement is stepped onto, not walked into */
	private addToWalk(tile: Tile, {x, y, z, rotation, scale, model, half, back, edge}: Shop): void {
		const {position, indices} = this.models.get(model);
		const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
		const place = (px: number, pz: number): [number, number] => [x + fz * px + fx * pz, z - fx * px + fz * pz];
		const triangles: number[] = [];
		const isEntrance = model === 'metroEntrance';

		for (let i = 0; i < indices.length; i += 3) {
			const corners = [indices[i], indices[i + 1], indices[i + 2]].map(index => position.subarray(index * 3, index * 3 + 3));

			if (corners.some(corner => corner[1] > PavementHeight * 2) && !(isEntrance && isStepTriangle(corners))) {
				for (const [px, py, pz] of corners) {
					const [tileX, tileZ] = place(px * scale, pz * scale);

					triangles.push(tileX, y + py * scale, tileZ);
				}
			}
		}

		const [a, b, c, d] = [place(-half, back), place(half, back), place(half, edge), place(-half, edge)];

		tile.shopTriangles.push(new Float32Array(triangles));

		// ahead of the pavement: the first floor under the feet counts
		for (const step of isEntrance ? EntranceSteps : []) {
			const [e, f, g, h] = [
				place(-EntranceHalf * scale, step.back * scale), place(EntranceHalf * scale, step.back * scale),
				place(EntranceHalf * scale, step.front * scale), place(-EntranceHalf * scale, step.front * scale)
			];

			tile.shopFloors.push({floor: [[e, f, g], [e, g, h]], floorHeight: y + step.height * scale});
		}

		tile.shopFloors.push({floor: [[a, b, c], [a, c, d]], floorHeight: y + PavementHeight * scale});
	}

	private look(): void {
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
			// A tile that came later, or one that draws a building again because the next one left
			const isNew = !this.tiles.has(tile) && ready.length > 0;
			const isBack = Array.from(tile.cutBuildings.keys()).some(id => tile.isBuildingVisible(id));

			if (isNew || isBack) {
				this.isChanged = this.cutInto(tile, ready) || this.isChanged;
			}
		}

		if (ground === null || y - ground > MaxViewHeight) {
			return;
		}

		const half = Config.TileSize / 2;
		const [next] = all
			.filter(tile => !this.tiles.get(tile)?.isReady)
			.map(tile => ({tile, away: Math.max(Math.abs(tile.position.x + half - x), Math.abs(tile.position.z + half - z)) - half}))
			.filter(({away}) => away < TileReach)
			.sort((a, b) => a.away - b.away);

		if (next) {
			this.fill(next.tile);
		}
	}

	/** One tile at a time gets its shops, as soon as their models are there */
	private fill(tile: Tile): void {
		const shops = this.plan(tile);

		if (!shops) {
			return;
		}

		const entry = this.tiles.get(tile) ?? {shops: [], houses: [], isReady: false};

		entry.isReady = true;
		this.tiles.set(tile, entry);

		const names = Array.from(new Set(shops.map(shop => shop.model)));

		Promise.all(names.map(name => this.load(name)))
			.then(() => this.build(tile, entry, shops.filter(shop => this.models.has(shop.model))))
			.catch(e => console.error(e));
	}

	/** Spread over some frames; nothing of it is seen before the end */
	private async build(tile: Tile, entry: TileShops, shops: Shop[]): Promise<void> {
		const pace = createPacer();
		const isGone = (): boolean => tile.disposed || this.tiles.get(tile) !== entry;

		// one tile after the other
		while (this.isBuilding) {
			await this.isBuilding;
		}

		if (isGone()) {
			return;
		}

		let done: () => void = null;
		this.isBuilding = new Promise(resolve => {
			done = resolve;
		});

		try {
			entry.shops = shops;

			for (const shop of shops) {
				this.addToWalk(tile, shop);
				await pace();
			}

			for (const other of Array.from(this.systemManager.getSystem(TileSystem).tiles.values())) {
				if (other.extrudedMesh && !isGone()) {
					this.cutInto(other, shops);
					await pace();
				}
			}

			// an entrance that appeared around the walking person must not keep them (#537)
			for (const shop of shops) {
				if (shop.model === 'metroEntrance' && !isGone()) {
					this.stepOutOf(shop);
				}
			}

			for (const house of Array.from(this.tiles.values()).flatMap(({houses}) => houses)) {
				cutHouse(house, this.getHouseModel(`${house.type}Mid`));
				await pace();
			}
		} finally {
			this.isBuilding = null;
			this.isChanged = true;
			done();
		}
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
		object.setInstancesInterleavedBuffer(new Float32Array(instances));
	}

	private showShops(): void {
		const lists = new Map<string, number[]>(Array.from(this.models.keys(), name => [name, []]));

		for (const {model, x, y, z, scale, rotation, tile} of this.getShops()) {
			lists.get(model)?.push(x + tile.x - this.origin.x, y, z + tile.z - this.origin.z, scale, rotation);
		}

		for (const [name, instances] of lists) {
			if (ShopNames.has(name)) {
				this.show(`shop_${name}`, this.models.get(name), instances);
			}
		}
	}

	/** Scooters, stools, tables and benches stand where the models want them */
	private showThings(x: number, z: number): void {
		const lists = new Map<string, number[]>();

		for (const shop of this.getShops()) {
			const [worldX, worldZ] = [shop.x + shop.tile.x, shop.z + shop.tile.z];

			if (Math.hypot(worldX - x, worldZ - z) > ThingReach * shop.scale) {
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

	/** The townhouses with a shop in them and the linings of the holes, all in one: each is cut differently */
	private showHouses(name: string, houses: {house: CutHouse; model: string}[], shops: Shop[]): void {
		const model = this.joinHouses(houses, shops);

		if (!model) {
			this.objects.get(name)?.setInstancesInterleavedBuffer(new Float32Array(0));
			return;
		}

		this.getObject(name, model).setModel(model);
		this.show(name, model, [0, 0, 0, 1, 0]);
	}

	/** One model of them all, null when there are none */
	private joinHouses(houses: {house: CutHouse; model: string}[], shops: Shop[]): ModelSourceBuffers {
		const white = ModelPalette.getUVs(new Float32Array([1, 1, 1]));
		const pieces = houses.map(({house, model}) => (
			{x: house.x, y: house.y, z: house.z, corners: cutHouse(house, this.getHouseModel(model))}
		)).concat(shops.map(shop => (
			{x: shop.x + shop.tile.x, y: shop.y, z: shop.z + shop.tile.z, corners: getLining(shop, white)}
		)));
		const count = pieces.reduce((sum, piece) => sum + piece.corners.length, 0) / HouseCorner;

		if (count === 0) {
			return null;
		}

		const model: ModelSourceBuffers = {
			position: new Float32Array(count * 3),
			normal: new Float32Array(count * 3),
			color: new Float32Array(count * 3),
			uv: new Float32Array(count * 2),
			indices: Uint32Array.from({length: count}, (_, i) => i),
			boundingBox: new AABB3D()
		};
		let at = 0;

		pieces.forEach(({corners: piece, ...place}) => {
			const [offsetX, offsetZ] = [place.x - this.origin.x, place.z - this.origin.z];

			model.boundingBox.includePoint(new Vec3(offsetX, place.y, offsetZ));

			for (let from = 0; from < piece.length; from += HouseCorner, at++) {
				for (let k = 0; k < 3; k++) {
					model.position[at * 3 + k] = piece[from + k] + (k === 0 ? offsetX : k === 2 ? offsetZ : 0);
					model.normal[at * 3 + k] = piece[from + 3 + k];
					model.color[at * 3 + k] = piece[from + 6 + k];
				}

				model.uv[at * 2] = piece[from + 9];
				model.uv[at * 2 + 1] = piece[from + 10];
			}
		});

		// The houses are bigger than their places
		model.boundingBox.min = new Vec3(model.boundingBox.min.x - 20, model.boundingBox.min.y - 20, model.boundingBox.min.z - 20);
		model.boundingBox.max = new Vec3(model.boundingBox.max.x + 20, model.boundingBox.max.y + 30, model.boundingBox.max.z + 20);

		return model;
	}

	/** The detailed townhouses have many thousands of triangles each: only near ones are drawn with them, as SceneSystem does */
	private updateHouses(x: number, z: number): void {
		const all = Array.from(this.tiles.values()).flatMap(entry => entry.houses)
			.map(house => ({house, isNear: Math.hypot(house.x - x, house.z - z) < HouseNearDistance * house.scale}));
		const near = all.filter(({isNear}) => isNear).map(({house}) => ({house, model: house.type}));
		// also changes when the detailed ones have been downloaded
		const key = near.map(({house, model}) => `${house.x},${house.z},${this.getHouseModel(model).indices.length}`).join();

		if (this.isChanged || key !== this.nearHouses) {
			this.nearHouses = key;
			this.showHouses('shop_houses_near', near, []);

			// The shadow is that of the simple one, as for the townhouses without a shop
			if (near.length > 0) {
				this.objects.get('shop_houses_near').shadowModel =
					this.joinHouses(near.map(({house}) => ({house, model: `${house.type}Mid`})), []);
			}

			this.showHouses(
				'shop_houses_far',
				all.filter(({isNear}) => !isNear).map(({house}) => ({house, model: `${house.type}Mid`})),
				this.getShops()
			);
		}
	}

	public update(deltaTime: number): void {
		this.wait -= deltaTime || 0;

		if (this.wait > 0 || this.isBuilding) {
			return;
		}

		this.wait = LookEvery;
		this.look();

		if (this.tiles.size === 0 && !this.isChanged) {
			return;
		}

		const {x, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;

		if (Math.max(Math.abs(x - this.origin.x), Math.abs(z - this.origin.z)) > OriginReach) {
			Object.assign(this.origin, {x: Math.round(x), z: Math.round(z)});
			this.isChanged = true;
		}

		this.updateHouses(x, z);

		if (this.isChanged) {
			this.showShops();
		}

		if (this.isChanged || Math.hypot(x - this.thingsAt.x, z - this.thingsAt.z) > ThingReach / 8) {
			Object.assign(this.thingsAt, {x, z});
			this.showThings(x, z);
		}

		this.isChanged = false;
	}
}

const ShopNames = new Set<string>(ShopOrder.flatMap(kind => ShopKinds[kind].models));
