import System from "../System";
import SceneSystem from "./SceneSystem";
import TerrainSystem from "./TerrainSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import Crowd, {Town} from "../world/people/Crowd";
import loadPeople, {Frames, People} from "../world/people/PeopleLoader";
import MathUtils from "~/lib/math/MathUtils";
import TileSystem from "./TileSystem";
import Settlement from "../world/people/Settlement";
import {isInTestArea} from "../world/testArea";

/** People are only shown when the camera is this low above the ground, metres */
const MaxViewHeight = 120;
const MaxDeltaTime = 0.1;
/** How far from a building people still go, metres */
const HouseReach = 20;

type Motion = keyof typeof Frames;

export default class PeopleSystem extends System {
	/** One object for every still picture: `objects[look][motion][frame]` */
	private objects: Record<Motion, GenericInstancedObject[]>[] = [];
	private tall: number[] = [];
	private crowd: Crowd = null;
	private loading: boolean = false;

	public postInit(): void {
	}

	/** Loaded the first time the camera comes down, so a visit from above costs nothing */
	private async load(): Promise<void> {
		this.loading = true;

		try {
			const people = await loadPeople();

			this.addObjects(people);
			const tiles = this.systemManager.getSystem(TileSystem);
			const {x, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;
			const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
			const settlement = new Settlement(() => tiles.tiles.values(), MathUtils.getTileSizeInMeters(16), HouseReach * scale, scale);
			const isHomesOnly = (px: number, pz: number): boolean => isInTestArea(MathUtils.meters2degrees(px, pz));
			// everybody has a home in the test area first; elsewhere they are still passers-by
			const town: Town = {
				allows: (px, pz) => settlement.allows(px, pz),
				count: (px, pz, radius) => settlement.count(px, pz, radius),
				getHomes: (px, pz, radius) => settlement.getHomes(px, pz, radius).filter(home => isHomesOnly(home.x, home.z)),
				isHomesOnly
			};
			this.crowd = new Crowd(people.models.length, Math.random, town);
		} catch (e) {
			console.warn('No people: the model library is not available', e);
		}
	}

	private addObjects({models, picture}: People): void {
		const scene = this.systemManager.getSystem(SceneSystem);

		this.tall = models.map(person => person.tall);
		this.objects = models.map((person, look) => {
			const motions = {} as Record<Motion, GenericInstancedObject[]>;

			for (const motion of Object.keys(Frames) as Motion[]) {
				motions[motion] = person[motion].map((model, frame) => {
					const object = new GenericInstancedObject(model);
					object.picture = picture;
					scene.addInstancedObject(`person_${look}_${motion}_${frame}`, object);

					return object;
				});
			}

			return motions;
		});
	}

	public update(deltaTime: number): void {
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const {x, y, z} = camera.position;
		const ground = heights.getHeightGlobalInterpolated(x, z, true);
		const visible = ground !== null && y - ground < MaxViewHeight;

		if (visible && !this.loading) {
			this.load();
		}

		if (!this.crowd) {
			return;
		}

		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const originX = Math.round(x);
		const originZ = Math.round(z);
		const instances: Map<GenericInstancedObject, number[]> = new Map();

		if (visible) {
			this.crowd.update(x, z, scale, Math.min(MaxDeltaTime, deltaTime || 0));

			for (const walker of this.crowd.walkers) {
				const height = heights.getHeightGlobalInterpolated(walker.x, walker.z, true);

				if (walker.hidden || height === null) {
					continue;
				}

				const motion: Motion = walker.walking ? 'Walk' : 'Idle';
				const object = this.objects[walker.look][motion][Math.floor(walker.phase * Frames[motion])];
				const list = instances.get(object) ?? [];
				list.push(walker.x - originX, height, walker.z - originZ, scale * this.tall[walker.look], walker.heading);
				instances.set(object, list);
			}
		}

		for (const motions of this.objects) {
			for (const object of [...motions.Walk, ...motions.Idle]) {
				const list = instances.get(object) ?? [];

				if (list.length === 0 && object.instanceCount === 0) {
					continue;
				}

				object.position.set(originX, 0, originZ);
				object.updateMatrix();
				object.updateMatrixWorld();
				object.setInstancesInterleavedBuffer(new Float32Array(list));
			}
		}
	}
}
