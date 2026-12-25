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
import ModelManager from "../objects/models/ModelManager";
import InstancedAircraftPart from "../objects/InstancedAircraftPart";
import Terrain from "../objects/Terrain";
import Tile from "~/app/objects/Tile";
import SettingsSystem from "~/app/systems/SettingsSystem";
import InstancedTree from "~/app/objects/InstancedTree";
import AdvancedInstancedObject from "~/app/objects/AdvancedInstancedObject";
import InstancedObject from "~/app/objects/InstancedObject";
import {Tile3DInstanceLODConfig, Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import Camera from "~/lib/core/Camera";
import Utils from "~/app/Utils";
import {AircraftPartType} from "~/app/vehicles/aircraft/Aircraft";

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
}

const GenericModels: Tile3DInstanceType[] = [
	'adColumn', 'transmissionTower', 'hydrant', 'trackedCrane', 'towerCrane', 'bench', 'picnicTable', 'busStop',
	'windTurbine', 'memorial', 'statueSmall', 'statueBig', 'sculpture', 'shrubbery', 'utilityPole'
];

export default class SceneSystem extends System {
	public scene: Object3D;
	public objects: SceneObjects;
	public pivotDelta: Vec2 = new Vec2();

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
			instancedAircraftParts: new Map()
		};


		this.objects.instancedObjects.set('tree', new InstancedTree(ModelManager.getTreeModel()));

		for (const name of GenericModels) {
			this.objects.instancedObjects.set(name, new GenericInstancedObject(ModelManager.getEmptyModel(name)));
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
		for (const name of [...GenericModels, 'wire'] as Tile3DInstanceType[]) {
			ModelManager.loadModel(name)
				.then(model => this.objects.instancedObjects.get(name).setModel(model))
				.catch(e => console.error(e));
		}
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

	public updateInstancedObjectsBuffers(
		tiles: Tile[],
		camera: Camera,
		origin: Vec2
	): void {
		for (const [name, instancedObject] of this.objects.instancedObjects.entries()) {
			const buffers: Float32Array[] = [];
			const config = Tile3DInstanceLODConfig[name as Tile3DInstanceType];
			let count = 0;

			for (const tile of tiles) {
				const bbox0 = tile.getInstancesBoundingBox(name as Tile3DInstanceType, 0);

				if (!bbox0) {
					continue;
				}

				if (
					camera.isFrustumIntersectsBoundingBox(bbox0.toSpace(tile.matrixWorld)) &&
					tile.distanceToCamera < config.LOD0MaxDistance
				) {
					const tileBuffer = tile.getInstanceBufferWithTransform(name as Tile3DInstanceType, 0, origin);

					if (tileBuffer) {
						buffers.push(tileBuffer);
						count++;
					}

					continue;
				}

				const bbox1 = tile.getInstancesBoundingBox(name as Tile3DInstanceType, 1);

				if (
					camera.isFrustumIntersectsBoundingBox(bbox1.toSpace(tile.matrixWorld)) &&
					tile.distanceToCamera < config.LOD1MaxDistance
				) {
					const tileBuffer = tile.getInstanceBufferWithTransform(name as Tile3DInstanceType, 1, origin);

					if (tileBuffer) {
						buffers.push(tileBuffer);
						count++;
					}
				}
			}

			instancedObject.position.set(origin.x, 0, origin.y);
			instancedObject.updateMatrix();
			instancedObject.updateMatrixWorld();

			const mergedBuffer = Utils.mergeTypedArrays(Float32Array, buffers);
			instancedObject.setInstancesInterleavedBuffer(mergedBuffer);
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

		//this.scene.updateMatrixRecursively();
		this.scene.updateMatrixWorldRecursively();

		this.objects.camera.updateMatrixWorldInverse();
		this.objects.camera.updateFrustum();
	}
}
