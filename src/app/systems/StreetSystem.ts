import System from "../System";
import SceneSystem from "./SceneSystem";
import TerrainSystem from "./TerrainSystem";
import TileSystem from "./TileSystem";
import ControlsSystem from "./ControlsSystem";
import PeopleSystem from "./PeopleSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelManager, {ModelSourceBuffers} from "../objects/models/ModelManager";
import {buildBagModel, buildCarModel, buildRiderModel} from "../world/street/vehicleModels";
import MathUtils from "~/lib/math/MathUtils";
import RoadSpace from "../../lib/game/roadSpace";
import {CarColors, createLane, drive, isOnRoad, Lane, place, RoadLine, ScooterKinds, unpackRoads} from "../../lib/game/traffic";
import {DAY} from "../../street/story";

// Cars and scooters on the roads (#24): a town has more of them than people on foot. They stop for good when it breaks out

/** Cars are shown when the camera is this low above the ground, metres */
const MaxViewHeight = 400;
const ViewRadius = 180;
const LookEvery = 1;
const MaxDeltaTime = 0.1;

export default class StreetSystem extends System {
	private objects: Map<string, GenericInstancedObject> = null;
	private roads: RoadLine[] = [];
	private readonly lanes: Map<string, Lane> = new Map();
	private near: Lane[] = [];
	private wait: number = 0;

	public postInit(): void {
	}

	/** Is this the carriageway, of the roads around the camera */
	public isOnRoad(x: number, z: number): boolean {
		return isOnRoad(this.roads, x, z);
	}

	/** Where a thing of `radius` metres meant for (x, z) stands clear of the roads around, or null (roadSpace.ts) */
	public keepOffRoads(x: number, z: number, radius: number, scale: number): [number, number] | null {
		// metres from the point itself: world coordinates are too big to divide and multiply back
		const roads = this.roads.map(({points, half}) => ({
			points: points.map(([px, pz]): [number, number] => [(px - x) / scale, (pz - z) / scale]),
			halfWidth: half / scale
		}));
		const to = new RoadSpace(roads).place(0, 0, radius);

		return to && [x + to[0] * scale, z + to[1] * scale];
	}

	private load(): void {
		const scene = this.systemManager.getSystem(SceneSystem);
		this.objects = new Map();
		const add = (name: string, model: ModelSourceBuffers): GenericInstancedObject => {
			const object = new GenericInstancedObject(model);
			this.objects.set(name, object);
			scene.addInstancedObject(`street_${name}`, object);

			return object;
		};

		for (let i = 0; i < CarColors; i++) {
			add(`car${i}`, buildCarModel(i));
		}

		add('rider', buildRiderModel());
		add('bag', buildBagModel());
		const scooters = Array.from({length: ScooterKinds}, (_, i) => add(`scooter${i}`, ModelManager.getEmptyModel('scooter')));
		ModelManager.loadScooters()
			.then(models => scooters.forEach((object, i) => object.setModel(models[i])))
			.catch(e => console.error(e));
	}

	/** The roads of the loaded tiles that come near the point, and their traffic */
	private look(x: number, z: number, scale: number): void {
		const size = MathUtils.getTileSizeInMeters(16);
		const reach = ViewRadius * scale;
		const near: Lane[] = [];
		const seen: Set<string> = new Set();
		this.roads = [];

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			const {x: tileX, z: tileZ} = tile.position;

			if (!tile.roads || x < tileX - reach || z < tileZ - reach || x > tileX + size + reach || z > tileZ + size + reach) {
				continue;
			}

			for (const road of unpackRoads(tile.roads, tileX, tileZ)) {
				const isNear = road.points.some(([px, pz], i) => {
					const [qx, qz] = road.points[i - 1] ?? [px, pz];

					// a long straight piece has no point near its middle
					return Math.hypot((px + qx) / 2 - x, (pz + qz) / 2 - z) < reach + Math.hypot(px - qx, pz - qz) / 2;
				});

				if (!isNear) {
					continue;
				}

				const key = `${road.points[0].join()} ${road.points[road.points.length - 1].join()}`;

				if (seen.has(key)) {
					continue;
				}

				seen.add(key);
				const lane = this.lanes.get(key) ?? createLane(road, scale);
				this.lanes.set(key, lane);
				this.roads.push(road);
				near.push(lane);
			}
		}

		this.near = near;
	}

	public update(deltaTime: number): void {
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const {x, y, z} = this.systemManager.getSystem(ControlsSystem).personPosition;
		const ground = heights.getHeightGlobalInterpolated(x, z, true);
		const visible = ground !== null && camera.position.y - ground < MaxViewHeight;
		const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const step = Math.min(MaxDeltaTime, deltaTime || 0);

		this.wait -= step;

		if (this.wait <= 0) {
			this.wait = LookEvery;

			if (visible) {
				this.look(x, z, scale);
			} else {
				this.near = [];
			}
		}

		if (!this.objects) {
			if (this.near.length === 0) {
				return;
			}

			this.load();
		}

		const people = this.systemManager.getSystem(PeopleSystem);
		const broken = people.storyTime >= DAY;
		const onFoot = y - ground < 3 ? {x, z} : null;
		const [originX, originZ] = [Math.round(x), Math.round(z)];
		const lists: Map<string, number[]> = new Map(Array.from(this.objects.keys(), name => [name, []]));
		const put = (name: string, px: number, pz: number, heading: number): void => {
			const height = heights.getHeightGlobalInterpolated(px, pz, true);

			if (height !== null && Math.hypot(px - x, pz - z) < ViewRadius * scale) {
				lists.get(name).push(px - originX, height, pz - originZ, scale, heading);
			}
		};

		for (const lane of visible ? this.near : []) {
			if (!broken) {
				drive(lane, step, scale, onFoot);
			}

			for (const vehicle of lane.vehicles) {
				if (broken && !vehicle.left) {
					continue;
				}

				const at = place(lane, vehicle, scale, broken);
				put(`${vehicle.type}${vehicle.color}`, at.x, at.z, at.heading);

				if (vehicle.type === 'scooter' && !broken) {
					put('rider', at.x, at.z, at.heading);
				}
			}
		}

		for (const {x: px, z: pz, heading} of visible ? people.bags : []) {
			put('bag', px, pz, heading);
		}

		for (const [name, object] of this.objects) {
			const list = lists.get(name);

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
