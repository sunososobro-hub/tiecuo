import System from '../System';
import Object3D from '~/lib/core/Object3D';
import PerspectiveCamera from '~/lib/core/PerspectiveCamera';
import Vec2 from '~/lib/math/Vec2';
import TileSystem from './TileSystem';
import GenericInstancedObject from "../objects/GenericInstancedObject";
import HouseModels from "~/app/objects/models/HouseModels";
import {createShadowBox, getShadowPlace} from "~/app/objects/models/shadowBox";
import StretchedInstancedObject from "~/app/objects/StretchedInstancedObject";
import ModelManager, {ModelSourceBuffers} from "../objects/models/ModelManager";
import Terrain from "../objects/Terrain";
import Tile from "~/app/objects/Tile";
import SettingsSystem from "~/app/systems/SettingsSystem";
import InstancedTree from "~/app/objects/InstancedTree";
import AdvancedInstancedObject from "~/app/objects/AdvancedInstancedObject";
import InstancedObject from "~/app/objects/InstancedObject";
import Config from "~/app/Config";
import {HouseMidDistance, HouseNearDistance, HouseRecipes} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {LODConfig, Tile3DInstanceLODConfig, Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import Camera from "~/lib/core/Camera";
import {ShopSignCount} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";
import {ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import Utils from "~/app/Utils";
import {HandPart} from "~/app/systems/HandsSystem";
import {FlatBorder, FlatPlants, loadFlatPlant} from "~/app/objects/models/flatPlants";
import Plants, {TileInstances} from "~/app/objects/Plants";
import {FarmSizes, FarmSource, PlantSets, PlantSource, PlantSources} from "~/app/objects/models/plantPlacing";

interface SceneObjects {
	wrapper: Object3D;
	camera: PerspectiveCamera;
	tiles: Tile[];
	terrain: Terrain;
	instancedObjects: Map<string, InstancedObject>;
	/** The player's own, empty when they are not seen */
	hands: HandPart[];
}

import loadLitter, {LitterNames, QuayFittingNames} from "~/app/world/street/loadLitter";

const GenericModels: Tile3DInstanceType[] = [
	'adColumn', 'transmissionTower', 'hydrant', 'trackedCrane', 'towerCrane', 'bench', 'picnicTable', 'busStop',
	'windTurbine', 'memorial', 'statueSmall', 'statueBig', 'sculpture', 'shrubbery', 'utilityPole', 'plainPole', 'plainPoleTransformer', 'riverRocks', 'riverRocksFar', 'tetrapod', 'seaRock', 'seaRockFar', 'flowerPot',
	'streetLamp', 'transformerBox', 'mailboxPair', 'trafficCone', 'trafficLight', 'steelFloorNet', 'steelFloorSlab', 'steelFloorFrame', 'steelTop', 'siteFence'
];

/** Darker towards the water. In the palette a face between two of its colors runs over all that lies between them there: black and red spots (#1375).
 * The plain poles are dirty at the foot and under the arm */
const SmoothColors: Tile3DInstanceType[] = ['tetrapod', 'plainPole', 'plainPoleTransformer'];

export default class SceneSystem extends System {
	public scene: Object3D;
	public objects: SceneObjects;
	public pivotDelta: Vec2 = new Vec2();
	/** How far away houses turn into plain ones, of the usual distance: less on a slow graphics card */
	public houseReach: number = 1;
	/** The same for the detailed ones, with thousands of triangles each. Phones only */
	public nearReach: number = 1;
	private readonly farShadows: StretchedInstancedObject = new StretchedInstancedObject(createShadowBox());
	private readonly waitingModels: Map<string, () => Promise<void>> = new Map();
	/** By the names the map tiles have them under, once they are there */
	private readonly plants: Map<string, Plants> = new Map();
	/** Null with ?flatplants=0, to compare */
	public readonly flat: FlatBorder = !/[?&]flatplants=0\b/.test(location.search) ? new FlatBorder() : null;

	public postInit(): void {
		this.initScene();
		this.listenToSettings();
		this.listenToScreenResize();
	}

	private initScene(): void {
		this.scene = new Object3D();

		const wrapper = new Object3D();
		const camera = new PerspectiveCamera({
			fov: this.getCameraFoVFromSettings(),
			near: 10,
			far: 100000,
			aspect: window.innerWidth / window.innerHeight
		});
		const tiles = new Object3D();
		const terrain = new Terrain();

		this.objects = {
			wrapper,
			camera,
			tiles: [],
			terrain,
			instancedObjects: new Map(),
			hands: []
		};


		this.objects.instancedObjects.set('tree', new InstancedTree(ModelManager.getTreeModel()));
		// Only the names the tiles have them under: they have no models but those of Plants
		for (const source of ['giantTaro', 'townShrub']) {
			this.objects.instancedObjects.set(source, new GenericInstancedObject(ModelManager.getEmptyModel('shrubbery')));
		}

		for (const source of Object.keys(FarmSizes)) {
			this.objects.instancedObjects.set(source, new GenericInstancedObject(this.getEmptyFarmModel(source as FarmSource)));
		}

		for (const name of GenericModels) {
			this.objects.instancedObjects.set(name, new GenericInstancedObject(ModelManager.getEmptyModel(name)));
		}

		for (const {name, model} of HouseModels.getSimpleModels()) {
			const object = new GenericInstancedObject(model);

			object.castsShadow = !name.endsWith('Far');
			this.objects.instancedObjects.set(name, object);
		}

		this.farShadows.isShadowOnly = true;
		this.objects.instancedObjects.set('houseFarShadow', this.farShadows);

		for (let i = 0; i < ShopSignCount; i++) {
			const model = `shopSign${String(i + 1).padStart(2, '0')}`;
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(model));

			this.objects.instancedObjects.set(`shopSign${i}`, object);
			this.waitingModels.set(`shopSign${i}`, () => ModelManager.loadExactColors(model)
				.then(loaded => object.setModel(loaded))
				.catch(e => console.error(e)));
		}

		for (let i = 0; i < ScooterColors.length; i++) {
			for (const name of [`scooter${i}`, `scooter${i}Far`]) {
				this.objects.instancedObjects.set(name, new GenericInstancedObject(ModelManager.getEmptyModel('scooter')));
			}
		}

		// Litter brings its own picture (loadLitter.ts)
		for (const name of LitterNames) {
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(name));

			// flat on the ground: only the bags throw a shadow
			object.castsShadow = name === 'trash_bags';
			this.objects.instancedObjects.set(name, object);
			this.waitingModels.set(name, () => loadLitter(name, object).catch(e => console.error(e)));
		}

		// Like the litter; they stand or hang where they are put
		for (const name of QuayFittingNames) {
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(name));

			this.objects.instancedObjects.set(name, object);
			this.waitingModels.set(name, () => loadLitter(name, object, 0).catch(e => console.error(e)));
		}

		this.objects.instancedObjects.set('wire', new AdvancedInstancedObject(ModelManager.getEmptyModel('wire')));

		this.loadModels();

		this.scene.add(wrapper);
		wrapper.add(
			camera, tiles, terrain,
			...this.objects.instancedObjects.values()
		);
	}

	private loadModels(): void {
		HouseModels.loadDetailedModels()
			.then(models => {
				for (const {name, model} of models) {
					this.objects.instancedObjects.get(name).setModel(model);
				}
			})
			.catch(e => console.error(e));

		// The rest is downloaded when the first one of its kind is there to be seen (#7)
		let scooters: Promise<void> = null;
		const loadScooters = (): Promise<void> => scooters ??= ModelManager.loadScooters()
			.then(models => models.forEach(({parked, far}, i) => {
				this.objects.instancedObjects.get(`scooter${i}`).setModel(parked);
				this.objects.instancedObjects.get(`scooter${i}Far`).setModel(far);
			}))
			.catch(e => console.error(e));

		for (let i = 0; i < ScooterColors.length; i++) {
			this.waitingModels.set(`scooter${i}`, loadScooters);
			this.waitingModels.set(`scooter${i}Far`, loadScooters);
		}

		for (const name of [...GenericModels, 'wire'] as Tile3DInstanceType[]) {
			this.waitingModels.set(name, () => (SmoothColors.includes(name) ? ModelManager.loadExactColors(name) : ModelManager.loadModel(name))
				.then(model => this.objects.instancedObjects.get(name).setModel(model))
				.catch(e => console.error(e)));
		}

		this.waitForPlants();
		this.waitForFlatPlants();
	}

	private getEmptyFarmModel(source: FarmSource): ModelSourceBuffers {
		const [width, height] = FarmSizes[source];

		return {
			...ModelManager.getEmptyModel('shrubbery'),
			boundingBox: new AABB3D(new Vec3(-width / 2, 0, -width / 2), new Vec3(width / 2, height, width / 2))
		};
	}

	private waitForFlatPlants(): void {
		if (!this.flat) {
			return;
		}

		for (const [source, plant] of Object.entries(FlatPlants)) {
			const object = new GenericInstancedObject(this.getEmptyFarmModel(source as FarmSource));

			this.objects.instancedObjects.set(plant.flat, object);
			this.waitingModels.set(plant.flat, () => loadFlatPlant(plant, object)
				.then(() => {
					object.onShown = (): void => this.flat.setShown(source);
				})
				.catch(e => {
					console.warn(`${source} is never flat`, e);
					this.flat.giveUp(source);
				}));
		}
	}

	/** The models of objects/models/plantList.ts. The simple ones of before stay for when the library cannot be reached */
	private waitForPlants(): void {
		for (const sources of PlantSets) {
			const fallbacks = sources.map(name => this.waitingModels.get(name)).filter(Boolean);
			let loading: Promise<void> = null;
			const load = (): Promise<void> => loading ??= Plants.load(sources)
				.then(plants => {
					sources.forEach(source => this.plants.set(source, plants));

					for (const [name, object] of plants.getObjects()) {
						this.addInstancedObject(name, object);
					}
				})
				.catch(async e => {
					console.warn(`No ${sources.join(', ')} from the model library`, e);
					await Promise.all(fallbacks.map(fallback => fallback()));
				});

			for (const name of sources) {
				this.waitingModels.set(name, load);
			}
		}
	}

	private loadIfSeen(name: string, instances: Float32Array): void {
		const load = instances.length > 0 && this.waitingModels.get(name);

		if (load) {
			this.waitingModels.delete(name);
			load();
		}
	}

	/** For things that are placed by another system, not by the map tiles */
	public addInstancedObject(name: string, object: InstancedObject): void {
		this.objects.instancedObjects.set(name, object);
		this.objects.wrapper.add(object);
	}

	private getCameraFoVFromSettings(): number {
		const settings = this.systemManager.getSystem(SettingsSystem).settings;

		return settings.get('fov').numberValue;
	}

	private listenToSettings(): void {
		const settings = this.systemManager.getSystem(SettingsSystem).settings;

		settings.onChange('fov', ({numberValue}) => {
			this.objects.camera.fov = numberValue;
			this.objects.camera.updateProjectionMatrix();
		});
	}

	private listenToScreenResize(): void {
		window.addEventListener('resize', () => this.resize());
	}

	private resize(): void {
		const width = window.innerWidth;
		const height = window.innerHeight;

		this.objects.camera.aspect = width / height;
		this.objects.camera.updateProjectionMatrix();
	}

	private updateTiles(): void {
		const tiles = this.systemManager.getSystem(TileSystem).tiles;

		for (const tile of tiles.values()) {
			if (!tile.parent) {
				this.objects.wrapper.add(tile);
				this.objects.tiles.push(tile);
			}
		}

		for (let i = 0; i < this.objects.tiles.length; i++) {
			if (!this.objects.tiles[i].parent) {
				this.objects.tiles.splice(i, 1);
				--i;
			}
		}
	}

	/** Levels of detail that are chosen by the distance of every single instance */
	private updateRangedInstances(
		name: string,
		instancedObject: InstancedObject,
		{source, range, noShadow}: LODConfig,
		tiles: Tile[],
		camera: Camera,
		origin: Vec2,
		isSeen: (box: AABB3D) => boolean
	): void {
		const isShadow = camera !== this.objects.camera;
		const {x, y, z} = this.flat && FlatPlants[source] ? this.flat.eye : this.objects.camera.position;
		const reach = (distance: number): number => distance * (
			distance === HouseMidDistance ? this.houseReach : distance === HouseNearDistance ? this.nearReach : 1
		);
		const usual: [number, number] = [
			isShadow && noShadow ? Infinity : (isShadow && range[0] === HouseNearDistance ? 0 : reach(range[0])), reach(range[1])
		];
		const [from, to] = this.flat?.getRange(name, source, usual) ?? usual;
		const tileRadius = Config.TileSize * Math.SQRT1_2 + 20;
		const buffers: Float32Array[] = [];

		for (const tile of tiles) {
			const bbox = from < to && tile.getInstancesBoundingBox(source, 0);

			if (
				!bbox || tile.distanceToCamera - tileRadius > to ||
				Math.hypot(tile.distanceToCamera + tileRadius, y) < from ||
				!isSeen(bbox.toSpace(tile.matrixWorld))
			) {
				continue;
			}

			const all = tile.getInstanceBufferWithTransform(source, 0, origin);

			if (tile.distanceToCamera - tileRadius >= from && Math.hypot(tile.distanceToCamera + tileRadius, y) < to) {
				buffers.push(all);
				continue;
			}

			const picked: number[] = [];

			for (let i = 0; i < all.length; i += 5) {
				const distance = Math.hypot(all[i] + origin.x - x, all[i + 1] - y, all[i + 2] + origin.y - z);

				if (distance >= from && distance < to) {
					picked.push(all[i], all[i + 1], all[i + 2], all[i + 3], all[i + 4]);
				}
			}

			buffers.push(new Float32Array(picked));
		}

		instancedObject.position.set(origin.x, 0, origin.y);
		instancedObject.updateMatrix();
		instancedObject.updateMatrixWorld();
		const mergedBuffer = Utils.mergeTypedArrays(Float32Array, buffers);
		instancedObject.setInstancesInterleavedBuffer(mergedBuffer);
		this.loadIfSeen(name, mergedBuffer);
	}

	public updateInstancedObjectsBuffers(
		tiles: Tile[],
		camera: Camera,
		origin: Vec2,
		isSeen: (box: AABB3D) => boolean = (box): boolean => camera.isFrustumIntersectsBoundingBox(box)
	): void {
		for (const [name, instancedObject] of this.objects.instancedObjects.entries()) {
			const buffers: Float32Array[] = [];
			const config = Tile3DInstanceLODConfig[name as Tile3DInstanceType];

			// Placed by its own system
			if (!config) {
				continue;
			}

			if (config.source) {
				this.updateRangedInstances(name, instancedObject, config, tiles, camera, origin, isSeen);
				continue;
			}

			const tileInstances: TileInstances[] = [];

			for (const tile of tiles) {
				// Asked first: most things are only drawn nearby, and the boxes of two hundred kinds in all tiles take long
				if (tile.distanceToCamera >= Math.max(config.LOD0MaxDistance, config.LOD1MaxDistance)) {
					continue;
				}

				const bbox0 = tile.getInstancesBoundingBox(name as Tile3DInstanceType, 0);

				if (!bbox0) {
					continue;
				}

				if (
					tile.distanceToCamera < config.LOD0MaxDistance &&
					isSeen(bbox0.toSpace(tile.matrixWorld))
				) {
					const tileBuffer = tile.getInstanceBufferWithTransform(name as Tile3DInstanceType, 0, origin);

					if (tileBuffer) {
						buffers.push(tileBuffer);
						tileInstances.push([tile, tileBuffer]);
					}

					continue;
				}

				const bbox1 = tile.getInstancesBoundingBox(name as Tile3DInstanceType, 1);

				if (
					tile.distanceToCamera < config.LOD1MaxDistance &&
					isSeen(bbox1.toSpace(tile.matrixWorld))
				) {
					const tileBuffer = tile.getInstanceBufferWithTransform(name as Tile3DInstanceType, 1, origin);

					if (tileBuffer) {
						buffers.push(tileBuffer);
						tileInstances.push([tile, tileBuffer]);
					}
				}
			}

			instancedObject.position.set(origin.x, 0, origin.y);
			instancedObject.updateMatrix();
			instancedObject.updateMatrixWorld();

			const mergedBuffer = Utils.mergeTypedArrays(Float32Array, buffers);
			// Loaded plants draw these themselves and leave only what stays a flat picture or a simple model
			const plants = this.plants.get(name);
			const isFlat = this.flat !== null && name in FlatPlants;

			instancedObject.setInstancesInterleavedBuffer(plants ? plants.place(
				name as PlantSource, tileInstances, isFlat ? this.flat.eye : this.objects.camera.position, origin, camera !== this.objects.camera,
				isFlat ? this.flat.getRange(name, name as Tile3DInstanceType, [0, Infinity])[1] : Infinity
			) : mergedBuffer);
			this.loadIfSeen(name, mergedBuffer);
		}

		this.updateFarShadows(origin);
	}

	/** Of the farthest townhouses, whatever their kind, all at once: one draw, and not one for each of a dozen kinds (#1330) */
	private updateFarShadows(origin: Vec2): void {
		const places: number[] = [];

		HouseRecipes.forEach((house, i) => {
			const {instances, instanceCount} = this.objects.instancedObjects.get(`house${i}Far`);
			const box = HouseModels.getFarBox(house);

			for (let k = 0; k < instanceCount; k++) {
				places.push(...getShadowPlace(box, [...instances.subarray(k * 5, k * 5 + 5), 1, 1, 1]));
			}
		});

		this.farShadows.position.set(origin.x, 0, origin.y);
		this.farShadows.updateMatrix();
		this.farShadows.updateMatrixWorld();
		this.farShadows.placeInstances(places);
	}

	/**
	 * The town moves under the camera with every step, so all of it has to be worked out again. three.js has places of its own: with it nobody asks for
	 * those of the two hundred kinds of instances or of what lies in a tile, only for the tiles, the camera and the names (#598)
	 */
	private updateMatrices(): void {
		this.scene.updateMatrixWorldFromParent();
		this.objects.wrapper.updateMatrixWorldFromParent();

		for (const object of this.objects.wrapper.children) {
			if (!(object instanceof InstancedObject)) {
				object.updateMatrixWorldFromParent();
			}
		}
	}

	public update(deltaTime: number): void {
		const cameraPos = this.objects.camera.position;

		this.pivotDelta = new Vec2(
			this.objects.wrapper.position.x + cameraPos.x,
			this.objects.wrapper.position.z + cameraPos.z
		);

		this.objects.wrapper.position.x = -cameraPos.x;
		this.objects.wrapper.position.z = -cameraPos.z;
		this.objects.wrapper.updateMatrix();

		this.updateTiles();

		this.updateMatrices();

		this.objects.camera.updateMatrixWorldInverse();
		this.objects.camera.updateFrustum();
	}
}
