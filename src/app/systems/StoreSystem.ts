import System from "../System";
import SceneSystem from "./SceneSystem";
import TerrainSystem from "./TerrainSystem";
import TileSystem from "./TileSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelManager from "../objects/models/ModelManager";
import MathUtils from "~/lib/math/MathUtils";
import {HouseDepth, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {getPlaces, Place} from "../../lib/game/survival";
import {findFrontWall, Spot, StoreFront} from "../../lib/game/storeFronts";

// The fronts of convenience stores (#183), where the map says there is one. Loaded only when the camera comes near

const MaxViewHeight = 600;
/** Metres */
const ViewRadius = 300;
/** Seconds between looks at what is around: tiles and places arrive while one stands there */
const LookEvery = 1;
const Names = ['storeFrontA', 'storeFrontB', 'storeShell'] as const;

interface Store extends Spot {
	front: StoreFront;
	/** No building there: the store stands by itself and needs a back */
	alone: boolean;
}

export default class StoreSystem extends System {
	private objects: Record<string, GenericInstancedObject> = null;
	private stores: Store[] = [];
	private wait: number = 0;

	public postInit(): void {
	}

	private load(): void {
		const scene = this.systemManager.getSystem(SceneSystem);
		this.objects = {};

		for (const name of Names) {
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(name));
			this.objects[name] = object;
			scene.addInstancedObject(name, object);
			ModelManager.loadModel(name)
				.then(model => object.setModel(model))
				.catch(e => console.error(e));
		}
	}

	private look(places: Place[], x: number, z: number, scale: number): Store[] {
		const tiles = Array.from(this.systemManager.getSystem(TileSystem).tiles.values());
		const tileSize = MathUtils.getTileSizeInMeters(16);
		const stores: Store[] = [];

		for (const place of places) {
			if (!place.front) {
				continue;
			}

			const at = MathUtils.degrees2meters(place.lat, place.lon);

			if (Math.hypot(at.x - x, at.y - z) > ViewRadius * scale) {
				continue;
			}

			// the tile of the point; until its buildings are there nothing is put up
			const tile = tiles.find(t => (
				at.x >= t.position.x && at.x < t.position.x + tileSize &&
				at.y >= t.position.z && at.y < t.position.z + tileSize
			));

			if (!tile?.extrudedMesh) {
				continue;
			}

			// the townhouses, as boxes in the tile's own coordinates
			const houses = Array.from(tile.instanceBuffers).filter(([name]) => /^house\d+$/.test(name)).map(([, b]) => b.rawLOD0);
			const inHouse = (px: number, pz: number): boolean => houses.some(list => {
				for (let i = 0; i < list.length; i += 5) {
					const [hx, , hz, size, rotation] = list.subarray(i, i + 5);
					const [fx, fz] = [Math.sin(rotation), Math.cos(rotation)];
					const across = (px - hx) * fz - (pz - hz) * fx;
					const along = (px - hx) * fx + (pz - hz) * fz;

					if (Math.abs(across) < HouseWidth / 2 * size && along < 0 && along > -HouseDepth * size) {
						return true;
					}
				}

				return false;
			});

			const spot = findFrontWall(
				tile.extrudedMesh.positions, at.x - tile.position.x, at.y - tile.position.z, scale, inHouse
			);

			stores.push(spot ?
				{...spot, x: spot.x + tile.position.x, z: spot.z + tile.position.z, front: place.front, alone: false} :
				{x: at.x, z: at.y, rotation: 0, size: 1, front: place.front, alone: true});
		}

		return stores;
	}

	public update(deltaTime: number): void {
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const {x, y, z} = camera.position;
		const ground = heights.getHeightGlobalInterpolated(x, z, true);
		const visible = ground !== null && y - ground < MaxViewHeight;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);

		this.wait -= deltaTime || 0;

		if (this.wait <= 0) {
			this.wait = LookEvery;
			this.stores = visible ? this.look(getPlaces(), x, z, scale) : [];

			if (this.stores.length > 0 && !this.objects) {
				this.load();
			}
		}

		if (!this.objects) {
			return;
		}

		const [originX, originZ] = [Math.round(x), Math.round(z)];
		const lists: Record<string, number[]> = {storeFrontA: [], storeFrontB: [], storeShell: []};

		for (const store of this.stores) {
			// a step out from the wall, where the ground before the door is
			const height = heights.getHeightGlobalInterpolated(
				store.x + Math.sin(store.rotation) * scale, store.z + Math.cos(store.rotation) * scale, true
			);

			if (height === null) {
				continue;
			}

			const instance = [store.x - originX, height, store.z - originZ, scale * store.size, store.rotation];

			lists[store.front === 'a' ? 'storeFrontA' : 'storeFrontB'].push(...instance);

			if (store.alone) {
				lists.storeShell.push(...instance);
			}
		}

		for (const name of Names) {
			const object = this.objects[name];

			if (lists[name].length === 0 && object.instanceCount === 0) {
				continue;
			}

			object.position.set(originX, 0, originZ);
			object.updateMatrix();
			object.updateMatrixWorld();
			object.setInstancesInterleavedBuffer(new Float32Array(lists[name]));
		}
	}
}
