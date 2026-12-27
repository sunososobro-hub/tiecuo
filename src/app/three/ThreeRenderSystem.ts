import '../../../partmoor/budget.js';
import '../../../partmoor/warmup.js';
import * as THREE from 'three/webgpu';
import {CSMShadowNode} from 'three/addons/csm/CSMShadowNode.js';
import Menu from "~/app/menu/menuState";
import System from "~/app/System";
import SceneSystem from "~/app/systems/SceneSystem";
import TerrainSystem from "~/app/systems/TerrainSystem";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import Config from "~/app/Config";
import Tile from "~/app/objects/Tile";
import InstancedObject from "~/app/objects/InstancedObject";
import GenericInstancedObject from "~/app/objects/GenericInstancedObject";
import ModelManager from "~/app/objects/models/ModelManager";
import ModelPalette from "~/app/objects/models/ModelPalette";
import ResourceLoader from "~/app/world/ResourceLoader";
import {ExtrudedLayers} from "~/app/render/textures/createExtrudedMeshTexture";
import {ProjectedLayers} from "~/app/render/textures/createProjectedMeshTexture";
import {TreePictures} from "~/app/render/textures/createTreeTexture";
import {
	InstanceStructure, InstanceStructureSchemas, Tile3DInstanceLODConfig, Tile3DInstanceType
} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import {Tile3DBuffersExtruded, Tile3DBuffersProjected} from "~/lib/tile-processing/tile3d/buffers/Tile3DBuffers";
import Vec2 from "~/lib/math/Vec2";
import AABB3D from "~/lib/math/AABB3D";
import MathUtils from "~/lib/math/MathUtils";
import GroundHeights from "~/app/three/GroundHeights";
import {FineRings} from "~/app/three/ringGrid";
import {getLongLensFov, isZombieView} from "~/app/three/bodycamMotion";
import MapLight from "~/app/three/light";
import loadOutdoor from "~/app/three/outdoor";
import {getShadowFar, getShadowSize, setShadowBias} from "~/app/three/shadowTuning";
import BuiltUpLand from "~/app/three/BuiltUpLand";
import PictureArray from "~/app/three/PictureArray";
import {NearPictures} from "~/app/three/nearFacades";
import MapMaterials, {createViewUniforms, ViewUniforms} from "~/app/three/materials";
import PictureQuality from "~/app/three/PictureQuality";
import thinOut, {ThinnedOut} from "~/app/three/thinOut";
import {giveUp, isPhone, isWebGLForced, stopDrawing} from "~/app/three/engineChoice";
import ControlsSystem from "~/app/systems/ControlsSystem";
import {SkyUniforms, ThreePart, ThreeParts} from "~/app/three/parts";
import timing, {measure} from "~/app/three/timing";
import {FringeFlag, getGroundRuns, GroundKind, GroundRun} from "~/app/three/projectedRuns";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import resources from '~/resources/resources.json';
import type {ResourceJSON} from "~/app/world/ResourceLoader";
import libraryTextures from '~/resources/libraryTextures.json';
import type {GroundSource} from "~/lib/tile-processing/tile3d/groundMaterials";
import TilePages, {Lot} from "~/app/three/TilePages";
import {Tuning} from "~/lib/game/tuning";
import {updateMaterialScale} from "~/app/three/materialScale";
import {isDebugMode} from "~/app/debug";
import startRecord from "~/app/startRecord";
import {setHighlight} from "~/app/three/materialPick";
import {pickMode} from "~/app/three/pickMode";
import {findByTerrain, findByTextureId, getTextureUses, TextureUse} from "~/app/three/groundCatalog";
import {findTriangle, findVertex, GroundArrays, groundKindAt} from "~/app/three/groundSample";
import {
	GroundLayout, GroundOwner, Nobody, packGround, WaterLayout
} from "~/app/three/vertexPacking";
import {
	createHouseGeometry, createInstanceGeometry, createPackedGeometry, createTerrainGeometry, setInstances
} from "~/app/three/geometry";

/** Graphics cards count in floats: far from the origin everything would shake. Meters from the pivot before it moves along */
const PivotReach = 2000;
/** The patterns on the ground start again every so many meters */
const PatternSize = Config.TileSize * Config.TerrainDetailUVScale;
/** Instances are chosen again after this many meters, this much turning (of the view direction) or this many milliseconds */
const ChooseMeters = 3;
const ChooseTurn = 0.03;
const ChooseEvery = 500;
/** Things this far outside the view are still there: their shadows reach into it, and the next turn of the head */
const ViewMargin = 120;
/** Seconds to change to the lens of a person on foot, and back */
const LongLensSeconds = 0.5;

/** A new engine that has not started by then, or fails before then, hands over to the old one. Milliseconds */
const StartTime = 30000;
/** A phone builds shaders more slowly, and slow is not broken */
const PhoneStartTime = 90000;
/** Only the shadow maps see what is on this layer */
const ShadowLayer = 1;
/** Around the box of the houses, for the ground of the tile: how far below and above, meters */
const GroundDepth = 100;
const GroundHeight = 4000;
/** The corners of the picture are farther away than its middle */
const CornerReach = 1.4;
/** A shadow reaches this far out of the thing that throws it, at the most. Meters */
const ShadowLength = 120;
/** Lie on the ground or are thinner than a pixel of the shadow map: nobody misses their shadows, and each cascade draws them again */
const WithoutShadow = ['shrubbery', 'flowerPot', 'wire', 'rice', 'riceFar'];

/** Cars and scooters, and who rides them: they lean with the road */
const OnWheels = /^(scooter\d|street_(car|parked|ridden|far|rider))/;

/** For what need not be there at once: milliseconds in each frame, and at the most in a slow one */
const WorkTime = 4;
const WorkTimeMost = 40;

/** Long enough for the nearest shadow map to be drawn anew at any quality */
const SampleFrames = 4;

const LandPictures = [
	'concreteDiffuse', 'concreteNormal', 'weedySoilDiffuse', 'weedySoilNormal', 'weedsDiffuse', 'forestFloorDiffuse', 'gravelDiffuse',
	'cliffRockDiffuse', 'rockLayeredDiffuse'
];

/** What ?debug tells of a spot of the ground (#458) */
export interface GroundInfo {
	name: string;
	places: string[];
	textures: (TextureUse & {file: string})[];
	/** The map object there, and which of the three picked the material (#460) */
	source: GroundSource;
}

/** The file of the parts library that is drawn for a name of resources.json */
function getLibraryFile(name: string): string {
	const {url} = (resources as ResourceJSON)[name];

	return (libraryTextures.files as Record<string, string>)[url] ?? url;
}

/** A tile in the picture. Its houses are a mesh of their own, its ground lies in the pages all tiles share, see `TilePages` */
interface TileMeshes {
	/** What the parts have added */
	group: any;
	slot: number;
	houses: any;
	ground: {pages: TilePages; lot: Lot}[];
	interior: any;
	interiorSource: object;
	box: any;
	/** ?debug only: the ground as the tile gave it, to tell which map object a spot is from (#460) */
	origins?: Pick<Tile3DBuffersProjected, 'positionBuffer' | 'textureIdBuffer' | 'sources'>;
}

interface InstanceMesh {
	mesh: any;
	model: object;
	instances: Float32Array;
	structure: InstanceStructure;
	/** For each shadow map: how many of the instances it can see */
	shadowCounts: number[];
	throwsShadow: boolean;
	/** Is drawn until this one is ready */
	previous: any;
	/** Throws the shadow of a model with too many triangles for that: the same places, a simpler model */
	stand: any;
	standModel: object;
	standInstances: Float32Array;
}

/** Draws the map with three.js, on WebGPU or, where there is none, WebGL2. Takes the place of RenderSystem, see docs/engine-three.md */
export default class ThreeRenderSystem extends System {
	public renderer: any;
	private isReady: boolean = false;
	public readonly scene: any = new THREE.Scene();
	public readonly camera: any = new THREE.PerspectiveCamera();
	public readonly world: any = new THREE.Group();
	private parts: ThreePart[] = [];
	public readonly pivot: Vec2 = new Vec2(Infinity, Infinity);
	public readonly view: ViewUniforms = createViewUniforms(FineRings + Config.TerrainRingCount);
	private light: MapLight;
	private readonly isZombie: boolean = isZombieView(location.search);
	/** 0 the usual lens, 1 the long one */
	private longLens: number = 0;
	public shadows: any = null;
	private lensKey: string = '';
	private frame: number = 0;
	public heights: GroundHeights;
	public builtUp: BuiltUpLand;
	private pictures: PictureArray[] = [];
	public materials: MapMaterials;
	public quality: PictureQuality;
	private shadowSize: number = 0;
	private shadowFar: number = 0;
	private shadowSetting: string = 'off';
	/** The numbers the shadows were set up with: new ones are a new object */
	private shadowTuning: object = null;
	/** What need not be there at once, a few milliseconds in each frame: tiles, pictures, heights. Lowest order first, meters from the camera */
	public readonly work: PartmoorBudget = Partmoor.createBudget();
	/** Nothing enters the scene before it is ready: `await warmup.prepare(mesh)` */
	public warmup: PartmoorWarmup;
	/** Those of the samples whose shadow shaders have not been built yet */
	private shadowSamples: any[] = [];
	private sampleFrames: number = 0;
	/** Tiles that are being made into meshes */
	private readonly building: Map<Tile, TileMeshes> = new Map();
	/** Houses and ground of all tiles. For the ground there is one for each kind and layer */
	private readonly groundPages: Map<string, TilePages> = new Map();
	/** Numbers of tiles in `ViewUniforms.tiles` that are not used */
	private readonly freeSlots: number[] = Array.from({length: Nobody}, (_, i) => Nobody - 1 - i);
	/** For each number the views it is in, and whether the ground reaches so far */
	private readonly seen: Uint8Array = new Uint8Array(Nobody + 1);
	private readonly isGrounded: Uint8Array = new Uint8Array(Nobody + 1);
	private readonly viewVolume: any = new THREE.Frustum();
	private readonly viewMatrix: any = new THREE.Matrix4();
	private readonly tileBox: any = new THREE.Box3();
	private readonly tileCorner: any = new THREE.Vector3();
	private palette: any;
	private paletteVersion: number = -1;
	private readonly pictureMaterials: Map<ImageBitmap, any> = new Map();
	private readonly wheelMaterials: Map<ImageBitmap, any> = new Map();
	/** Leaves cut out of a picture, near and far */
	private readonly foliageMaterials: Map<ImageBitmap, any>[] = [new Map(), new Map()];
	private readonly tiles: Map<Tile, TileMeshes> = new Map();
	private readonly instances: Map<InstancedObject, InstanceMesh> = new Map();
	/** Their shaders are there */
	private readonly readyMaterials: Set<any> = new Set();
	private readonly chosen = {x: Infinity, y: 0, z: 0, direction: new THREE.Vector3(), time: 0, tiles: ''};

	public postInit(): void {
		let patience = 0;
		const wait = (): void => {
			patience = window.setTimeout(() => {
				// behind another page nothing is drawn and no shader gets ready
				if (document.visibilityState === 'visible') {
					giveUp('it does not start');
				} else {
					wait();
				}
			}, isPhone() ? PhoneStartTime : StartTime);
		};

		wait();
		this.start().then(() => clearTimeout(patience)).catch(giveUp);
	}

	/** Errors that do not throw and would leave the screen black */
	private watchForFailure(): void {
		const startedAt = performance.now();
		const isStarting = (): boolean => performance.now() - startedAt < StartTime;
		const {onError} = this.renderer;

		this.renderer.onError = (info: any): void => {
			onError.call(this.renderer, info);
			startRecord.noteError(info);

			if (isStarting()) {
				giveUp(info);
			}
		};
		this.renderer.debug.onShaderError = (gl: any, program: any): void => {
			giveUp(gl.getProgramInfoLog(program));
		};
		this.renderer.onDeviceLost = (info: unknown): void => {
			this.isReady = false;
			stopDrawing(info);
		};
	}

	private async start(): Promise<void> {
		const canvas = <HTMLCanvasElement>document.getElementById('canvas');

		// Before anything is waited for: what nobody has asked for by then is not downloaded with the rest
		this.createPictures();

		// Fetched while the graphics card gets ready
		const outdoor = loadOutdoor();

		this.renderer = new THREE.WebGPURenderer({
			canvas,
			antialias: true,
			// from 5 cm in front of the eyes to 100 km away
			reversedDepthBuffer: true,
			powerPreference: 'high-performance',
			forceWebGL: isWebGLForced(location.search)
		});
		// Asks for WebGPU and takes WebGL2 when there is none
		await this.renderer.init();
		this.watchForFailure();

		this.renderer.info.autoReset = false;
		// Model and view are multiplied before they get to the graphics card, which would lose the centimeters
		this.renderer.highPrecision = true;
		this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
		this.renderer.toneMappingExposure = 0.92;
		this.renderer.shadowMap.enabled = true;
		this.renderer.shadowMap.type = THREE.PCFShadowMap;

		this.view.viewBit.onRenderUpdate(({camera}: any) => this.getViewBit(camera));
		this.light = new MapLight(this.renderer, this.scene, this.camera, await outdoor);
		this.light.listenToSettings(this.systemManager);
		this.light.getShadows = (): any[] => this.shadows?.lights.map(({shadow}: any) => shadow) ?? [];
		this.createTerrain();
		this.scene.add(this.world);
		this.listenToSettings();
		this.resize();
		window.addEventListener('resize', () => this.resize());
		this.warmup = Partmoor.createWarmup(THREE, {
			renderer: this.renderer, scene: this.scene, camera: this.camera, target: () => this.light.target
		});
		this.parts = ThreeParts.map(create => create(this));
		// The ground and the sky: until they are there nothing can be seen. The rest is built while the player looks around
		await this.warmup.prepare(this.scene);
		this.createSamples();
		this.isReady = true;
		startRecord.reach('引擎好了', this.backendName);

		if (timing) {
			timing.renderer = this.renderer;
		}

		console.log(`three.js r${THREE.REVISION}, ${this.backendName}`);
	}

	private get backendName(): string {
		return this.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
	}

	/** For the frame meter */
	public get note(): string {
		if (!this.isReady) {
			return 'three';
		}

		const {render} = this.renderer.info;

		return `three ${this.backendName} · 畫質${this.quality.level.name} · ${render.drawCalls} 次 · ${(render.triangles / 1e6).toFixed(1)} 百萬面`;
	}

	/** ?debug (#458): the material of the ground seen at a point of the screen, and all ground of it lights up */
	public pickGround(clientX: number, clientY: number): GroundInfo | null {
		const controls = this.systemManager.getSystem(ControlsSystem);
		// the picture is taken with a longer lens than the controls know of
		const {camera: eyes} = this.systemManager.getSystem(SceneSystem).objects;
		const scale = Math.tan(this.camera.fov * Math.PI / 360) / Math.tan(eyes.effectiveFov * Math.PI / 360);
		const middle = [window.innerWidth / 2, window.innerHeight / 2];
		const point = controls.pickGround(
			middle[0] + (clientX - middle[0]) * scale,
			middle[1] + (clientY - middle[1]) * scale
		);

		if (!point) {
			return null;
		}

		const spot = this.getGroundSpot(point.x, point.z);

		if (!spot?.material) {
			return null;
		}

		const {material, source} = spot;

		setHighlight(material);

		return {
			name: material.name,
			places: material.places,
			source,
			textures: getTextureUses(material).map(use => ({...use, file: getLibraryFile(use.texture)}))
		};
	}

	public clearGroundPick(): void {
		setHighlight(null);
	}

	private getGroundSpot(x: number, z: number): {material: ReturnType<typeof findByTextureId>; source: GroundSource} | null {
		const nobody: GroundSource = {object: null, choice: 'default'};
		for (const [tile, {ground, origins}] of this.tiles) {
			const north = (x - tile.position.x) / Config.TileSize;
			const east = (z - tile.position.z) / Config.TileSize;

			if (north < 0 || north >= 1 || east < 0 || east >= 1) {
				continue;
			}

			const arrays: GroundArrays[] = ground.map(({pages, lot}) => ({
				position: pages.getArray(lot, 'position'), uv: pages.getArray(lot, 'uv'), normalId: pages.getArray<Uint8Array>(lot, 'normalId')
			}));
			// The ragged edge of an area is there only in its middle, see `isOutsideFringe`
			const hit = findTriangle(arrays, x - tile.position.x, z - tile.position.z,
				(id, u) => id < FringeFlag || id === ProjectedTextures.Shore || Math.abs(u * 2 - 1) < 0.5);

			if (hit) {
				// What stands above the ground (kerbs, dividers) is laid by the game
				const vertex = !origins || hit.height > 0.05 ? -1 : findVertex(
					origins.positionBuffer, origins.textureIdBuffer, hit.id, x - tile.position.x, z - tile.position.z
				);
				const source = origins?.sources?.find(({start, count}) => vertex >= start && vertex < start + count);

				return {material: findByTextureId(hit.id), source: source ?? nobody};
			}

			const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
			const height = (dx: number, dz: number): number => heights.getHeightGlobalInterpolated(x + dx, z + dz, true) ?? 0;
			const slope = Math.hypot(height(2, 0) - height(-2, 0), height(0, 2) - height(0, -2)) / 4;
			const {x: offsetX, y: offsetZ} = this.view.patternOffset.value;

			return {material: findByTerrain(groundKindAt(
				x - this.pivot.x + offsetX, z - this.pivot.y + offsetZ,
				this.builtUp.getUsage(tile, north, east), slope, this.builtUp.getRoom(tile, north, east) ?? 0
			)), source: nobody};
		}

		return null;
	}

	private createPictures(): void {
		if (isDebugMode) {
			pickMode.isOn = true;
			pickMode.renderer = this;
		}

		const phone = isPhone();
		const size = phone ? 256 : 512;
		const anisotropy = phone ? 4 : 8;
		const houses = new PictureArray(ExtrudedLayers, 4, size, anisotropy, true, this.work, true);
		const nearHouses = new PictureArray(NearPictures, 3, phone ? 512 : 1024, anisotropy, true, this.work);
		const ground = new PictureArray(ProjectedLayers, 3, size, anisotropy, true, this.work, true);
		const land = new PictureArray(LandPictures, 1, size, 4, false, this.work);
		const grass = new PictureArray(['genericTerrainColor', 'genericTerrainNormal'], 1, size * 2, 4, false, this.work);
		const trees = new PictureArray(TreePictures, 1, size, anisotropy, false, this.work);
		const water = new THREE.Texture(ResourceLoader.get('waterNormal'));

		water.wrapS = water.wrapT = THREE.RepeatWrapping;
		water.needsUpdate = true;
		ResourceLoader.onImageLoad('waterNormal', image => {
			// another size needs another texture
			water.dispose();
			water.image = image;
			water.needsUpdate = true;
		});

		const {data, size: side} = ModelPalette.image;
		this.palette = new THREE.DataTexture(data, side, side, THREE.RGBAFormat);
		this.palette.minFilter = this.palette.magFilter = THREE.NearestFilter;

		this.pictures = [houses, nearHouses, ground, land, grass, trees];
		this.heights = new GroundHeights(this.systemManager.getSystem(TerrainSystem), Config.TerrainRingCount, this.work);
		this.builtUp = new BuiltUpLand();
		this.materials = new MapMaterials(
			this.view, {houses, nearHouses, ground, land, grass, trees, water}, this.heights, this.builtUp, this.palette, () => this.sky
		);
	}

	/** Most of the materials wait for the first tile, which takes a second or more to arrive: time enough to build their shaders */
	private createSamples(): void {
		const {house, surface, road, water, paint, fence, tree, wire} = this.materials;
		const corners = 3;
		const flat = {
			positionBuffer: new Float32Array(corners * 3),
			normalBuffer: new Float32Array(corners * 3),
			uvBuffer: new Float32Array(corners * 2),
			textureIdBuffer: new Uint8Array(corners),
			colorBuffer: new Uint8Array(corners * 3),
			boundingBox: {minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0}
		};
		const model = ModelManager.getEmptyModel('wire');
		const run = {kind: GroundKind.Surface, start: 0, count: corners};
		const ground = createPackedGeometry(packGround(flat, run, Nobody), GroundLayout);
		const river = createPackedGeometry(packGround(flat, {...run, kind: GroundKind.Water}, Nobody), WaterLayout);
		const instance = (structure: InstanceStructure): any => {
			const geometry = createInstanceGeometry(model, structure, 1);

			geometry.instanceCount = 1;

			return geometry;
		};

		const samples = new THREE.Group();

		const add = (geometry: any, material: any, castShadow: boolean = false): void => {
			const mesh = new THREE.Mesh(geometry, material);

			mesh.frustumCulled = false;
			mesh.receiveShadow = true;
			mesh.castShadow = castShadow;
			samples.add(mesh);
		};

		add(createHouseGeometry(flat as Tile3DBuffersExtruded, Nobody), house, true);
		[surface, road, paint].forEach(material => add(ground, material));
		add(river, water);
		add(ground, fence, true);
		add(instance(InstanceStructure.Tree), tree, true);
		[false, true].forEach(isOnWheels => add(
			instance(InstanceStructure.Generic), this.getInstanceMaterial(null, InstanceStructure.Generic, isOnWheels), true
		));
		add(instance(InstanceStructure.Advanced), wire);

		this.warmup.prepare(samples).then(() => {
			// They stay, unseen: a shader that nobody uses any more is thrown away
			this.scene.add(samples);
			samples.children.forEach((mesh: any) => {
				mesh.visible = false;
				this.readyMaterials.add(mesh.material);
			});
			this.shadowSamples = samples.children.filter((mesh: any) => mesh.castShadow);
		});
	}

	/** The shaders of the shadow maps are only built when something is drawn into one: one sample in every few frames */
	private castSampleShadows(): void {
		const [sample] = this.shadowSamples;

		if (!sample) {
			return;
		}

		if (!sample.visible) {
			sample.visible = true;
			this.sampleFrames = SampleFrames;
		} else if (--this.sampleFrames === 0) {
			sample.visible = false;
			this.shadowSamples.shift();
		}
	}

	private createTerrain(): void {
		const mesh = new THREE.Mesh(createTerrainGeometry(FineRings + Config.TerrainRingCount), this.materials.terrain);

		mesh.frustumCulled = false;
		mesh.receiveShadow = true;
		// after what hides it
		mesh.renderOrder = 1;
		this.scene.add(mesh);
	}

	private listenToSettings(): void {
		const {settings} = this.systemManager.getSystem(SettingsSystem);

		settings.onChange('terrainHeight', ({statusValue}) => this.heights.setEnabled(statusValue === 'on'), true);
		settings.onChange('shadows', ({statusValue}) => this.setShadows(statusValue), true);
		this.quality = new PictureQuality(settings);
		this.quality.onChange((_, index) => {
			this.light.setQuality(index);
			this.applyQuality();
		});
	}

	private setShadows(quality: string): void {
		this.shadows?.dispose();
		this.shadows = null;
		this.lensKey = '';
		this.shadowSetting = quality;
		this.sun.castShadow = quality !== 'off';

		if (quality === 'off') {
			return;
		}

		this.tuneShadows();
		this.sun.shadow.mapSize.set(this.shadowSize, this.shadowSize);
		this.sun.shadow.camera.near = 1;
		this.sun.shadow.camera.far = 6000;
		this.shadows = new CSMShadowNode(this.sun, {cascades: isPhone() ? 2 : 3, maxFar: this.shadowFar, mode: 'practical', lightMargin: 1000});
		this.shadows.fade = true;
		this.sun.shadow.shadowNode = this.shadows;
	}

	/** Without new shaders, so the config may come after the start (#448): `updateCamera` and `updateShadows` pass on distance and size */
	private tuneShadows(): void {
		this.shadowTuning = Tuning.light;
		this.shadowSize = getShadowSize(this.shadowSetting, isPhone());
		this.shadowFar = getShadowFar(isPhone());
		setShadowBias(this.sun.shadow, this.shadows?.lights.map(({shadow}: any) => shadow) ?? []);
		this.lensKey = '';
		// what throws a shadow is chosen again
		this.chosen.x = Infinity;
	}

	/** All of it without new shaders: the maps change their size, not their number */
	private applyQuality(): void {
		const {houseReach} = this.quality.level;

		this.resize();
		this.lensKey = '';
		// everything is chosen again
		this.chosen.x = Infinity;
		this.systemManager.getSystem(SceneSystem).houseReach = houseReach;
	}

	private resize(): void {
		// The old engine draws one pixel for each pixel of the page; a phone has three, half of them is a fair middle
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * this.quality.level.pixels);
		this.renderer.setSize(window.innerWidth, window.innerHeight, false);
	}

	public update(deltaTime: number): void {
		if (!this.isReady) {
			return;
		}

		try {
			this.draw(deltaTime);
		} catch (e) {
			this.isReady = false;
			giveUp(e);
		}
	}

	private draw(deltaTime: number): void {
		const now = performance.now();

		this.quality.tick(now, this.work.size > 0 || this.warmup.busy);
		this.updatePivot();

		if (this.shadowTuning !== Tuning.light) {
			this.tuneShadows();
		}

		this.updateCamera(deltaTime);
		this.light.update(this.systemManager, this.camera.position);
		this.view.sun.value.copy(this.light.sun.position).sub(this.light.sun.target.position).normalize();
		this.view.windowLight.value = this.systemManager.getSystem(MapTimeSystem).windowLightThreshold;
		this.view.windowGlow.value = Tuning.light.windowGlow;
		this.view.windowLit.value = Tuning.light.windowLit;
		this.view.wallNight.value = Tuning.light.wallNight;
		this.view.glassGlow.value = Tuning.light.glassGlow;
		updateMaterialScale();
		measure('地面', () => this.updateGround(now));
		// a tenth of a slow frame is not felt either, and what is missing gets there sooner
		measure('補東西', () => this.work.run(Math.max(WorkTime, Math.min(deltaTime * 100, WorkTimeMost))));
		this.pictures.forEach(picture => picture.update(now, !this.renderer.backend.isWebGPUBackend));
		measure('圖磚', () => this.updateTiles());
		measure('挑選', () => this.updateInstances(now));
		measure('零件', () => this.parts.forEach(part => part.update?.(deltaTime)));

		this.castSampleShadows();
		this.updateShadows();
		this.renderer.info.reset();
		measure('畫圖', () => this.drawPicture());
	}

	private drawPicture(): void {
		// With the flat map over everything there is nothing to see of the town
		if (Menu.open) {
			// the home page covers the town: no need to draw it yet
		} else if (this.mapShare < 1) {
			this.light.draw();
		} else {
			this.renderer.clear();
		}

		this.renderer.autoClear = false;

		for (const part of this.parts) {
			part.draw?.();
		}

		this.renderer.autoClear = true;
	}

	public get sun(): any {
		return this.light.sun;
	}

	public get skyLight(): any {
		return this.light.skyLight;
	}

	public get sky(): SkyUniforms {
		return this.light.sky;
	}

	/** How much of the picture is the flat map, 0 to 1 */
	public get mapShare(): number {
		const controls = this.systemManager.getSystem(ControlsSystem);

		return controls.isSlippyMapVisible ? Math.min(1, controls.slippyMapAndTilesFactor) : 0;
	}

	private updatePivot(): void {
		const {x, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;

		if (Math.max(Math.abs(x - this.pivot.x), Math.abs(z - this.pivot.y)) < PivotReach) {
			return;
		}

		this.pivot.set(Math.round(x / Config.TileSize) * Config.TileSize, Math.round(z / Config.TileSize) * Config.TileSize);
		this.view.patternOffset.value.set(this.pivot.x % PatternSize, this.pivot.y % PatternSize);
		this.world.position.set(-this.pivot.x, 0, -this.pivot.y);
		this.chosen.x = Infinity;

		for (const [tile, {group}] of this.tiles) {
			this.placeTile(tile, group);
		}
	}

	private updateCamera(deltaTime: number): void {
		const {camera: source} = this.systemManager.getSystem(SceneSystem).objects;
		const {camera} = this;
		const {x, y, z} = source.position;

		camera.matrix.fromArray(source.matrixWorld.values);
		camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
		camera.position.set(x - this.pivot.x, y, z - this.pivot.y);

		// A living person on foot; a phone held upright shows little of the street as it is
		const controls = this.systemManager.getSystem(ControlsSystem);
		const isLong = controls.walkState === 'walking' && !controls.ride && source.aspect > 1 && !this.isZombie;

		this.longLens = THREE.MathUtils.clamp(this.longLens + (isLong ? 1 : -1) * deltaTime / LongLensSeconds, 0, 1);

		const fov = getLongLensFov(source.effectiveFov, THREE.MathUtils.smoothstep(this.longLens, 0, 1));
		const key = [fov, source.aspect, source.near].join();

		if (key !== this.lensKey) {
			this.lensKey = key;
			camera.fov = fov;
			camera.aspect = source.aspect;
			camera.near = source.near;
			camera.far = source.far;
			camera.updateProjectionMatrix();

			if (this.shadows) {
				this.shadows.maxFar = this.shadowFar * this.quality.level.shadowReach;
				this.shadows.updateFrustums();
			}
		}

		camera.updateMatrixWorld();
		this.view.camera.value.set(camera.position.x, camera.position.z);
	}

	/** At the best, the nearest shadows are drawn anew in every frame, the next ones in every second, the farthest in every fourth */
	private updateShadows(): void {
		const {shadowDivider, shadowEvery} = this.quality.level;
		const size = Math.round(this.shadowSize / shadowDivider);

		++this.frame;

		this.shadows?.lights.forEach(({shadow}: any, i: number) => {
			const every = shadowEvery * 2 ** i;
			const isResized = shadow.mapSize.width !== size;

			if (isResized) {
				shadow.mapSize.set(size, size);
			}

			// The first time there is nothing to keep
			shadow.camera.layers.enable(ShadowLayer);
			shadow.autoUpdate = shadow.map === null;
			// never two of them in one frame, but for the nearest
			shadow.needsUpdate = isResized || this.frame % every === every >> 1;
		});
	}

	private updateGround(now: number): void {
		const terrainSystem = this.systemManager.getSystem(TerrainSystem);
		const {terrain, camera} = this.systemManager.getSystem(SceneSystem).objects;
		const {maskOrigin} = terrainSystem;
		const corner = MathUtils.tile2meters(maskOrigin.x, maskOrigin.y);

		this.heights.update(terrain, camera.position, now);
		this.heights.origins.forEach(({x, z}, i) => {
			this.view.ringOrigins.array[i].set(x - this.pivot.x, z - this.pivot.y);
		});
		this.view.mapCorner.value.set(corner.x - this.pivot.x, corner.y - this.pivot.y);
		this.view.time.value = now / 1000 % 3600;
		this.builtUp.updateMap(maskOrigin.x, maskOrigin.y);
	}

	private placeTile(tile: Tile, group: any): void {
		group.position.set(tile.position.x - this.pivot.x, 0, tile.position.z - this.pivot.y);
		group.updateMatrixWorld(true);
	}

	private updateTiles(): void {
		const current = new Set(this.systemManager.getSystem(SceneSystem).objects.tiles);

		for (const [tile, meshes] of this.tiles) {
			if (!current.has(tile)) {
				this.removeTile(tile, meshes);
			}
		}

		for (const [tile, meshes] of this.building) {
			if (!current.has(tile)) {
				this.building.delete(tile);
				this.work.drop(tile);
				this.freeTile(tile, meshes);
			}
		}

		for (const tile of current) {
			const meshes = this.tiles.get(tile);

			if (!meshes) {
				// The buffers arrive some time after the tile
				if (tile.extrudedMesh && !this.building.has(tile) && this.freeSlots.length > 0) {
					this.startTile(tile);
				}

				continue;
			}

			for (const {start, size, value} of tile.extrudedMesh.takeDisplayBufferPatches()) {
				const paint = meshes.houses.geometry.attributes.paint;

				for (let i = start; i < start + size; i++) {
					paint.array[i * 4 + 3] = value === Nobody ? Nobody : meshes.slot;
				}

				paint.addUpdateRange(start * 4, size * 4);
				paint.needsUpdate = true;
			}

			if (meshes.interiorSource !== (tile.interiorMesh ?? null)) {
				this.updateInterior(tile, meshes);
			}
		}

		this.updateTileTable();
	}

	/** Where every tile stands, which ring of the ground it lies on, and who sees it: the picture and each shadow map */
	private updateTileTable(): void {
		const table = this.view.tiles.array;
		const {x, z} = this.camera.position;
		const reaches = this.getShadowReaches();

		this.seen.fill(0);
		this.viewVolume.setFromProjectionMatrix(
			this.viewMatrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
			this.camera.coordinateSystem, this.camera.reversedDepth
		);

		for (const [tile, {slot, box}] of this.tiles) {
			const [left, top] = [tile.position.x - this.pivot.x, tile.position.z - this.pivot.y];
			const middle = Config.TileSize / 2;
			const ring = this.heights.getRing(tile.position.x + middle, tile.position.z + middle, Config.TileSize);
			const distance = Math.hypot(left + middle - x, top + middle - z) - Config.TileSize * Math.SQRT1_2;
			let views = 0;

			// what lies on the ground takes its height there, so the box is only sure from the side
			this.tileBox.copy(box).translate(this.tileCorner.set(left, 0, top));

			if (this.viewVolume.intersectsBox(this.tileBox)) {
				views = 1;
			}

			reaches.forEach((reach, i) => {
				if (distance < reach) {
					views |= 2 << i;
				}
			});

			this.seen[slot] = views;
			// -1: too far for the ground to be drawn, the houses are
			table[slot].set(left, top, ring, views);
			this.isGrounded[slot] = ring === -1 ? 0 : 255;
		}

		for (let slot = 0; slot < Nobody; slot++) {
			this.seen[slot] &= this.isGrounded[slot];
		}

		for (const pages of this.groundPages.values()) {
			pages.update(this.seen);
		}
	}

	/** Of the shadow maps, from the nearest: meters from the camera from which something can throw a shadow into it */
	private getShadowReaches(): number[] {
		return this.shadows?.breaks.map((end: number) => end * this.shadows.maxFar * CornerReach + ShadowLength) ?? [];
	}

	/** The bit in `ViewUniforms.tiles` */
	private getViewBit(camera: any): number {
		const map = this.shadows?.lights.findIndex(({shadow}: any) => shadow.camera === camera) ?? -1;

		return map < 0 ? 1 : 2 << map;
	}

	/** Things on the ground lie on top of each other: `layer` 0 is drawn first, and all tiles share its pages */
	private getGroundPages(kind: GroundKind | 'fence', layer: number): TilePages {
		const key = `${kind},${layer}`;

		if (!this.groundPages.has(key)) {
			const material = kind === 'fence' ? this.materials.fence : {
				[GroundKind.Surface]: this.materials.surface,
				[GroundKind.Road]: this.materials.road,
				[GroundKind.Water]: this.materials.water,
				[GroundKind.Paint]: this.materials.paint
			}[kind];

			this.groundPages.set(key, new TilePages(this.scene, {
				material,
				layout: kind === GroundKind.Water ? WaterLayout : GroundLayout,
				owner: GroundOwner,
				// after the ground
				renderOrder: kind === 'fence' ? 0 : 2 + layer,
				getShadowView: kind === 'fence' ? (camera): number => this.getViewBit(camera) : undefined
			}));
		}

		return this.groundPages.get(key);
	}

	private startTile(tile: Tile): void {
		const {minX, minY, minZ, maxX, maxY, maxZ} = tile.extrudedMesh.data.boundingBox;
		const box = new THREE.Box3(
			new THREE.Vector3(Math.min(0, minX), Math.min(-GroundDepth, minY), Math.min(0, minZ)),
			new THREE.Vector3(Math.max(Config.TileSize, maxX), Math.max(GroundHeight, maxY), Math.max(Config.TileSize, maxZ))
		);
		const meshes: TileMeshes = {
			group: new THREE.Group(), slot: this.freeSlots.pop(), houses: null, ground: [], interior: null, interiorSource: null, box
		};

		this.building.set(tile, meshes);
		this.work.add(() => this.buildTile(tile, meshes), {order: tile.distanceToCamera, key: tile});
	}

	/** Each step may be in another frame; the tile can go in between. Nobody sees it before the last one: its slot in the table is empty */
	private *buildTile(tile: Tile, meshes: TileMeshes): Generator<void> {
		const {group, slot} = meshes;
		const houses = tile.extrudedMesh.data;
		const count = houses.positionBuffer.length / 3;

		if (count > 0) {
			meshes.houses = this.createHouseMesh(createHouseGeometry(houses, slot));
			group.add(meshes.houses);
			yield;
		}

		const add = (pages: TilePages, data: Parameters<typeof packGround>[0], run: GroundRun): void => {
			meshes.ground.push({pages, lot: pages.add(run.count, slot, packGround(data, run, slot))});
		};

		for (const [layer, run] of getGroundRuns(tile.projectedMesh.data.textureIdBuffer).entries()) {
			add(this.getGroundPages(run.kind, layer), tile.projectedMesh.data, run);
			yield;
		}

		// Views of the pages, no copies
		const ground = meshes.ground.map(({pages, lot}) => ({
			position: pages.getArray(lot, 'position'), uv: pages.getArray(lot, 'uv'), normalId: pages.getArray<Uint8Array>(lot, 'normalId')
		}));
		const fences = tile.huggingMesh.data.textureIdBuffer.length;

		if (fences > 0) {
			add(this.getGroundPages('fence', 0), tile.huggingMesh.data, {kind: GroundKind.Surface, start: 0, count: fences});
			yield;
		}

		if (isDebugMode) {
			const {positionBuffer, textureIdBuffer, sources} = tile.projectedMesh.data;
			meshes.origins = {positionBuffer, textureIdBuffer, sources};
		}

		tile.projectedMesh.release();
		tile.huggingMesh.release();
		yield* this.builtUp.add(tile);
		yield;

		this.parts.forEach(part => part.addTile?.(tile, group, ground));
		this.placeTile(tile, group);
		this.building.delete(tile);
		this.tiles.set(tile, meshes);

		const ready = group.children.length > 0 ? this.warmup.prepare(group) : Promise.resolve();

		ready.then(() => {
			// it may have gone by now, or the origin has moved
			if (this.tiles.get(tile) === meshes) {
				this.placeTile(tile, group);
				this.scene.add(group);
			}
		});
	}

	/** The hollow houses around the walking person change as one mesh */
	private updateInterior(tile: Tile, meshes: TileMeshes): void {
		if (meshes.interior) {
			meshes.group.remove(meshes.interior);
			meshes.interior.geometry.dispose();
		}

		meshes.interiorSource = tile.interiorMesh ?? null;
		meshes.interior = null;

		if (tile.interiorMesh?.data.positionBuffer.length > 0) {
			meshes.interior = this.createHouseMesh(createHouseGeometry(tile.interiorMesh.data, meshes.slot));
			meshes.group.add(meshes.interior);
			meshes.group.updateMatrixWorld(true);
		}
	}

	/** Lies in the group of its tile, which says where it stands */
	private createHouseMesh(geometry: any): any {
		const mesh = new THREE.Mesh(geometry, this.materials.house);

		mesh.castShadow = mesh.receiveShadow = true;
		mesh.matrixAutoUpdate = false;

		return mesh;
	}

	private removeTile(tile: Tile, meshes: TileMeshes): void {
		this.scene.remove(meshes.group);
		this.tiles.delete(tile);
		this.freeTile(tile, meshes);

		meshes.interior?.geometry.dispose();

		this.parts.forEach(part => part.removeTile?.(tile, meshes.group));
	}

	private freeTile(tile: Tile, {slot, houses, ground}: TileMeshes): void {
		this.view.tiles.array[slot].set(0, 0, 0, 0);
		this.freeSlots.push(slot);
		this.builtUp.remove(tile);

		if (houses) {
			houses.geometry.dispose();
		}

		for (const {pages, lot} of ground) {
			pages.remove(lot);
		}
	}

	private updateInstances(now: number): void {
		const {objects} = this.systemManager.getSystem(SceneSystem);

		this.chooseInstances(now);

		if (this.paletteVersion !== ModelPalette.version) {
			this.paletteVersion = ModelPalette.version;
			this.palette.needsUpdate = true;
		}

		for (const [name, object] of objects.instancedObjects) {
			this.updateInstanceMesh(name, object);
		}
	}

	private chooseInstances(now: number): void {
		const sceneSystem = this.systemManager.getSystem(SceneSystem);
		const {camera, tiles} = sceneSystem.objects;
		const {chosen} = this;
		const {x, y, z} = camera.position;
		const direction = this.camera.getWorldDirection(new THREE.Vector3());
		const loaded = `${this.tiles.size},${tiles[tiles.length - 1]?.localId}`;

		if (
			Math.hypot(x - chosen.x, y - chosen.y, z - chosen.z) < ChooseMeters &&
			direction.distanceTo(chosen.direction) < ChooseTurn &&
			chosen.tiles === loaded && now - chosen.time < ChooseEvery
		) {
			return;
		}

		Object.assign(chosen, {x, y, z, direction, time: now, tiles: loaded});
		sceneSystem.updateInstancedObjectsBuffers(tiles, camera, this.pivot, (box: AABB3D) => camera.frustumPlanes.every(plane =>
			plane.x * (plane.x > 0 ? box.max.x : box.min.x) +
			plane.y * (plane.y > 0 ? box.max.y : box.min.y) +
			plane.z * (plane.z > 0 ? box.max.z : box.min.z) + plane.w > -ViewMargin
		));
	}

	private updateInstanceMesh(name: string, object: InstancedObject): void {
		let entry = this.instances.get(object);

		if (object.instanceCount === 0) {
			if (entry) {
				entry.mesh.visible = false;

				if (entry.previous) {
					entry.previous.visible = false;
				}

				if (entry.stand) {
					entry.stand.visible = false;
				}
			}

			return;
		}

		if (!entry || entry.model !== object.model) {
			// The last one that was drawn: of a model that never got ready nobody has seen anything
			const previous = entry && (entry.mesh.parent ? entry.mesh : entry.previous);

			const structure = Tile3DInstanceLODConfig[name as Tile3DInstanceType]?.structure ?? InstanceStructure.Generic;
			const mesh = new THREE.Mesh(
				createInstanceGeometry(object.model, structure, object.instanceCount),
				this.getInstanceMaterial(object, structure, OnWheels.test(name))
			);

			mesh.frustumCulled = false;
			mesh.receiveShadow = true;
			const throwsShadow = !WithoutShadow.includes(name) && !Tile3DInstanceLODConfig[name as Tile3DInstanceType]?.noShadow &&
				!(object instanceof GenericInstancedObject && !object.castsShadow);

			const isNewMaterial = !this.readyMaterials.has(mesh.material);

			entry = {
				mesh, model: object.model, instances: null, structure, shadowCounts: [], throwsShadow, previous,
				stand: entry?.stand, standModel: entry?.standModel, standInstances: null
			};
			this.limitShadows(entry, mesh);
			this.instances.set(object, entry);

			// Of a person there is one mesh for each moment of a step: those that share a material are drawn at once
			if (isNewMaterial) {
				this.showWhenReady(object, entry);
			} else {
				this.show(entry);
			}
		}

		if (entry.instances !== object.instances) {
			const {instances, counts} = this.getVisibleInstances(object, entry.structure);

			if (!setInstances(entry.mesh.geometry, instances)) {
				entry.mesh.geometry.dispose();
				entry.mesh.geometry = createInstanceGeometry(object.model, entry.structure, object.instanceCount);
				setInstances(entry.mesh.geometry, instances);
			}

			entry.instances = object.instances;
			entry.shadowCounts = counts;
			// A mesh that throws nothing still costs as much as the others
			entry.mesh.castShadow = entry.throwsShadow && counts.some(count => count > 0);
		}

		entry.mesh.visible = entry.mesh.geometry.instanceCount > 0;
		entry.mesh.position.set(object.position.x - this.pivot.x, object.position.y, object.position.z - this.pivot.y);

		if (Tile3DInstanceLODConfig[name as Tile3DInstanceType]?.noShadow) {
			this.updateStand(name, entry);
		}
	}

	/** A townhouse up close has 15000 triangles; its shadow is that of the townhouse across the street */
	private updateStand(name: string, entry: InstanceMesh): void {
		const {model} = this.systemManager.getSystem(SceneSystem).objects.instancedObjects.get(`${name}Mid`);
		const {instanceCount, userData} = entry.mesh.geometry;
		const instances = userData.buffer.array.subarray(0, instanceCount * userData.stride);

		if (!entry.stand || entry.standModel !== model) {
			if (entry.stand) {
				this.scene.remove(entry.stand);
				entry.stand.geometry.dispose();
			}

			entry.stand = new THREE.Mesh(createInstanceGeometry(model, entry.structure, instanceCount), entry.mesh.material);
			entry.standModel = model;
			entry.stand.layers.set(ShadowLayer);
			entry.stand.castShadow = true;
			entry.stand.frustumCulled = false;
			this.limitShadows(entry, entry.stand);
			this.scene.add(entry.stand);
			entry.standInstances = null;
		}

		if (entry.standInstances !== entry.instances) {
			if (!setInstances(entry.stand.geometry, instances)) {
				entry.stand.geometry.dispose();
				entry.stand.geometry = createInstanceGeometry(model, entry.structure, instanceCount);
				setInstances(entry.stand.geometry, instances);
			}

			entry.standInstances = entry.instances;
		}

		entry.stand.visible = instanceCount > 0;
		entry.stand.position.copy(entry.mesh.position);
	}

	private async showWhenReady(object: InstancedObject, entry: InstanceMesh): Promise<void> {
		await this.warmup.prepare(entry.mesh);

		if (this.instances.get(object) !== entry) {
			entry.mesh.geometry.dispose();
			return;
		}

		this.readyMaterials.add(entry.mesh.material);
		this.show(entry);
	}

	private show(entry: InstanceMesh): void {
		if (entry.previous) {
			this.scene.remove(entry.previous);
			entry.previous.geometry.dispose();
			entry.previous = null;
		}

		this.scene.add(entry.mesh);
	}

	/** The instances are sorted by distance, so each shadow map draws only the first of them */
	private limitShadows(entry: InstanceMesh, mesh: any): void {
		let all = 0;

		mesh.onBeforeShadow = (_renderer: any, _object: any, _camera: any, shadowCamera: any): void => {
			const map = this.shadows.lights.findIndex(({shadow}: any) => shadow.camera === shadowCamera);

			all = mesh.geometry.instanceCount;
			mesh.geometry.instanceCount = entry.shadowCounts[map] ?? all;
		};
		mesh.onAfterShadow = (): void => {
			mesh.geometry.instanceCount = all;
		};
	}

	private getVisibleInstances(object: InstancedObject, structure: InstanceStructure): ThinnedOut {
		const {min, max} = object.model.boundingBox;
		const {x, y, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;
		const reaches = this.getShadowReaches();

		return thinOut(
			object.instances,
			InstanceStructureSchemas[structure].componentsPerInstance,
			Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2,
			{x: x - object.position.x, y: y - object.position.y, z: z - object.position.z},
			// wires have three scales and no shadow
			structure === InstanceStructure.Advanced ? 0 : this.quality.level.smallestThing,
			reaches
		);
	}

	private getFoliageMaterial(picture: ImageBitmap, isFar: boolean): any {
		const materials = this.foliageMaterials[isFar ? 1 : 0];

		if (!materials.has(picture)) {
			const texture = new THREE.Texture(picture);

			texture.flipY = false;
			texture.needsUpdate = true;
			materials.set(picture, this.materials.createFoliage(texture, isFar));
		}

		return materials.get(picture);
	}

	private getInstanceMaterial(object: InstancedObject, structure: InstanceStructure, isOnWheels: boolean): any {
		if (structure === InstanceStructure.Tree) {
			return this.materials.tree;
		}

		if (structure === InstanceStructure.Advanced) {
			return this.materials.wire;
		}

		const picture = object instanceof GenericInstancedObject ? object.picture : null;

		if (object instanceof GenericInstancedObject && object.foliage > 0) {
			return this.getFoliageMaterial(object.picture, object.foliage === 2);
		}

		const materials = isOnWheels ? this.wheelMaterials : this.pictureMaterials;

		if (!materials.has(picture)) {
			const texture = picture && new THREE.Texture(picture);

			if (texture) {
				texture.flipY = false;
				texture.needsUpdate = true;
			}

			materials.set(picture, this.materials.createInstance(texture ?? undefined, isOnWheels));
		}

		return materials.get(picture);
	}
}
