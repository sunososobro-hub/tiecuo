import {isThreeEngine} from "~/app/three/engineChoice";
import System from '../System';
import Object3D from '~/lib/core/Object3D';
import PerspectiveCamera from '~/lib/core/PerspectiveCamera';
import Skybox from '../objects/Skybox';
import RenderableObject3D from '../objects/RenderableObject3D';
import Vec2 from '~/lib/math/Vec2';
import TileSystem from './TileSystem';
import CSM from "../render/CSM";
import MapTimeSystem from "./MapTimeSystem";
import Vec3 from "~/lib/math/Vec3";
import Labels from "../objects/Labels";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import HouseModels from "~/app/objects/models/HouseModels";
import ModelManager from "../objects/models/ModelManager";
import InstancedAircraftPart from "../objects/InstancedAircraftPart";
import Terrain from "../objects/Terrain";
import Tile from "~/app/objects/Tile";
import SettingsSystem from "~/app/systems/SettingsSystem";
import InstancedTree from "~/app/objects/InstancedTree";
import AdvancedInstancedObject from "~/app/objects/AdvancedInstancedObject";
import InstancedObject from "~/app/objects/InstancedObject";
import Config from "~/app/Config";
import {HouseMidDistance, HouseNearDistance} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";
import {LODConfig, Tile3DInstanceLODConfig, Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import Camera from "~/lib/core/Camera";
import {ShopSignCount} from "~/lib/tile-processing/tile3d/taiwan/shopSigns";
import {ScooterColors} from "~/lib/tile-processing/tile3d/taiwan/scooterColors";
import AABB3D from "~/lib/math/AABB3D";
import Utils from "~/app/Utils";
import {HandPart} from "~/app/systems/HandsSystem";
import {AircraftPartType} from "~/app/vehicles/aircraft/Aircraft";
import {FlatBorder, FlatPlants, loadFlatPlant} from "~/app/objects/models/flatPlants";
import Plants, {TileInstances} from "~/app/objects/Plants";
import {PlantSource, PlantSources} from "~/app/objects/models/plantPlacing";

interface SceneObjects {
	wrapper: Object3D;
	camera: PerspectiveCamera;
	skybox: Skybox;
	tiles: Tile[];
	csm: CSM;
	labels: Labels;
	terrain: Terrain;
	instancedObjects: Map<string, InstancedObject>;
	instancedAircraftParts: Map<AircraftPartType, InstancedAircraftPart>;
	/** The player's own, empty when they are not seen */
	hands: HandPart[];
}

import loadLitter, {LitterNames, QuayFittingNames} from "~/app/world/street/loadLitter";

const GenericModels: Tile3DInstanceType[] = [
	'adColumn', 'transmissionTower', 'hydrant', 'trackedCrane', 'towerCrane', 'bench', 'picnicTable', 'busStop',
	'windTurbine', 'memorial', 'statueSmall', 'statueBig', 'sculpture', 'shrubbery', 'utilityPole', 'betelPalm', 'banana', 'bananaFar', 'rice', 'riceFar', 'acacia', 'acaciaFar', 'riverRocks', 'riverRocksFar', 'tetrapod', 'seaRock', 'seaRockFar', 'flowerPot',
	'streetLamp', 'transformerBox', 'mailboxPair', 'trafficCone', 'trafficLight', 'steelFloorNet', 'steelFloorSlab', 'steelFloorFrame', 'steelTop', 'siteFence'
];

export default class SceneSystem extends System {
	public scene: Object3D;
	public objects: SceneObjects;
	public pivotDelta: Vec2 = new Vec2();
	/** How far away houses turn into plain ones, of the usual distance: less on a slow graphics card */
	public houseReach: number = 1;
	/** The same for the detailed ones, with thousands of triangles each. Phones only */
	public nearReach: number = 1;
	private readonly isThree: boolean = isThreeEngine(location.search);
	private readonly waitingModels: Map<string, () => Promise<void>> = new Map();
	private plants: Plants = null;
	/** Null in the old engine, and with ?flatplants=0, to compare */
	public readonly flat: FlatBorder = this.isThree && !/[?&]flatplants=0\b/.test(location.search) ? new FlatBorder() : null;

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
		const skybox = new Skybox();
		const tiles = new Object3D();
		const csm = new CSM({
			camera,
			near: camera.near,
			far: 4000,
			resolution: 2048,
			cascades: 3,
			shadowBias: -0.003,
			shadowNormalBias: 0.002,
		});
		const labels = new Labels();
		const terrain = new Terrain();

		this.objects = {
			wrapper,
			camera,
			skybox,
			tiles: [],
			csm,
			labels,
			terrain,
			instancedObjects: new Map(),
			instancedAircraftParts: new Map(),
			hands: []
		};


		this.objects.instancedObjects.set('tree', new InstancedTree(ModelManager.getTreeModel()));
		// Only the name the tiles have it under: it has no model but those of Plants
		this.objects.instancedObjects.set('giantTaro', new GenericInstancedObject(ModelManager.getEmptyModel('shrubbery')));

		for (const name of GenericModels) {
			this.objects.instancedObjects.set(name, new GenericInstancedObject(ModelManager.getEmptyModel(name)));
		}

		for (const {name, model} of HouseModels.getSimpleModels()) {
			this.objects.instancedObjects.set(name, new GenericInstancedObject(model));
		}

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

		// Litter brings its own picture (loadLitter.ts). The old engine gets the empty model: nothing to see, but the tiles know the name
		for (const name of LitterNames) {
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(name));

			// flat on the ground: only the bags throw a shadow
			object.castsShadow = name === 'trash_bags';
			this.objects.instancedObjects.set(name, object);

			if (this.isThree) {
				this.waitingModels.set(name, () => loadLitter(name, object).catch(e => console.error(e)));
			}
		}

		// Like the litter; they stand or hang where they are put
		for (const name of QuayFittingNames) {
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(name));

			this.objects.instancedObjects.set(name, object);

			if (this.isThree) {
				this.waitingModels.set(name, () => loadLitter(name, object, 0).catch(e => console.error(e)));
			}
		}

		this.objects.instancedObjects.set('wire', new AdvancedInstancedObject(ModelManager.getEmptyModel('wire')));

		this.loadModels();

		this.scene.add(wrapper);
		wrapper.add(
			camera, csm, skybox, tiles, labels, terrain,
			...this.objects.instancedObjects.values(),
			...this.objects.instancedAircraftParts.values()
		);
	}

	private loadModels(): void {
		HouseModels.loadDetailedModels(isThreeEngine(location.search))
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
			this.waitingModels.set(name, () => ModelManager.loadModel(name)
				.then(model => this.objects.instancedObjects.get(name).setModel(model))
				.catch(e => console.error(e)));
		}

		this.waitForPlants();
		this.waitForFlatPlants();
	}

	private waitForFlatPlants(): void {
		if (!this.flat) {
			return;
		}

		for (const [source, plant] of Object.entries(FlatPlants)) {
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(source));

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
		const fallbacks = PlantSources.map(name => this.waitingModels.get(name)).filter(Boolean);
		let loading: Promise<void> = null;
		const load = (): Promise<void> => loading ??= Plants.load()
			.then(plants => {
				this.plants = plants;

				for (const [name, object] of plants.getObjects()) {
					this.addInstancedObject(name, object);
				}
			})
			.catch(async e => {
				console.warn('No plants from the model library', e);
				await Promise.all(fallbacks.map(fallback => fallback()));
			});

		for (const name of PlantSources) {
			this.waitingModels.set(name, load);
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

	public getObjectsToUpdateMesh(): RenderableObject3D[] {
		const objects: Object3D[] = [this.scene];
		const result: RenderableObject3D[] = [];

		while (objects.length > 0) {
			const object = objects.shift();

			objects.push(...object.children);

			if (object instanceof RenderableObject3D && !object.isMeshReady()) {
				result.push(object);
			}
		}

		return result;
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
			const isPlant = this.plants !== null && PlantSources.includes(name);

			instancedObject.setInstancesInterleavedBuffer(isPlant ? this.plants.place(
				name as PlantSource, tileInstances, this.objects.camera.position, origin, camera !== this.objects.camera
			) : mergedBuffer);
			this.loadIfSeen(name, mergedBuffer);
		}
	}

	/**
	 * The town moves under the camera with every step, so all of it has to be worked out again. three.js has places of its own: with it nobody asks for
	 * those of the two hundred kinds of instances or of what lies in a tile, only for the tiles, the camera and the names (#598)
	 */
	private updateMatrices(): void {
		if (!this.isThree) {
			this.scene.updateMatrixWorldRecursively();
			return;
		}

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

		this.objects.skybox.position.set(cameraPos.x, cameraPos.y, cameraPos.z);
		this.objects.skybox.updateMatrix();

		const lightDirection = this.systemManager.getSystem(MapTimeSystem).lightDirection;
		const lightIntensity = this.systemManager.getSystem(MapTimeSystem).lightIntensity;

		this.objects.csm.direction = Vec3.clone(lightDirection);
		this.objects.csm.intensity = lightIntensity;
		this.objects.csm.update();

		this.updateTiles();

		this.updateMatrices();

		this.objects.camera.updateMatrixWorldInverse();
		this.objects.camera.updateFrustum();
	}
}
