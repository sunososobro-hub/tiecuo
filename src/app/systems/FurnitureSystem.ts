import System from "../System";
import SceneSystem from "./SceneSystem";
import TileSystem from "./TileSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import {isOnFloor, OpenedBuilding} from "../world/interiors/openBuilding";
import loadFurniture, {FurniturePart} from "../world/interiors/loadFurniture";
import {isInFootprint, isStoreyNear} from "../world/interiors/houseWalls";
import {extraOf, frameName, Frames, hasLid, splitByLid} from "../world/interiors/openingFrames";
import MathUtils from "~/lib/math/MathUtils";
import {spotKey} from "~/lib/game/hiding";
import ControlsSystem from "./ControlsSystem";

/** From the front door, in map units */
const UpstairsReach = 16;

/** Puts the furniture of the opened buildings on the screen. A model is loaded when a room first needs it */
export default class FurnitureSystem extends System {
	/** One object for every material of a model. Empty while loading, or if it could not be loaded */
	private readonly objects: Map<string, GenericInstancedObject[]> = new Map();

	/** Meters to the last piece that is drawn, by picture quality */
	public reach: number = Infinity;

	public postInit(): void {
	}

	private async load(model: string): Promise<void> {
		this.objects.set(model, []);

		try {
			const parts: FurniturePart[] = await loadFurniture(model);
			const scene = this.systemManager.getSystem(SceneSystem);

			for (const [name, own] of splitByLid(model, parts)) {
				this.objects.set(name, own.map(({buffers, picture}, i) => {
					const object = new GenericInstancedObject(buffers);
					object.picture = picture;
					scene.addInstancedObject(`furniture_${name}_${i}`, object);

					return object;
				}));
			}
		} catch (e) {
			console.warn(`No ${model}: the model library is not available`, e);
		}
	}

	/** The ground floor, and the floors above for whoever is close enough to climb there */
	private getFurnished(interior: OpenedBuilding, x: number, y: number, z: number): Pick<OpenedBuilding, 'furniture' | 'floorHeight'>[] {
		const {house, door} = interior;

		return house && (Math.hypot(door.x - x, door.z - z) < UpstairsReach || isOnFloor(x, z, interior.floor) || house.storeys[0].flats && isInFootprint(house, x, z)) ?
			[interior, ...house.storeys.slice(1).filter(storey => isStoreyNear(storey, y))] :
			[interior];
	}

	public update(): void {
		const camera = this.systemManager.getSystem(SceneSystem).objects.camera;
		const originX = Math.round(camera.position.x);
		const originZ = Math.round(camera.position.z);
		// somebody inside makes a piece tremble (#773), a searched one stands open (#815)
		const {shaking, opened} = this.systemManager.getSystem(ControlsSystem);
		const instances: Map<string, number[]> = new Map();

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			for (const {furniture = [], floorHeight} of tile.interiors.flatMap(o => this.getFurnished(o, camera.position.x - tile.position.x, camera.position.y, camera.position.z - tile.position.z))) {
				for (const {model, x, z, heading, size = 1} of furniture) {
					const worldX = x + tile.position.x, worldZ = z + tile.position.z;
					const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(worldX, worldZ).lat);
					const extra = extraOf.get(model);
					const names = extra ? [model, extra] : [model];

					for (const name of names) {
						instances.set(name, instances.get(name) ?? []);
					}

					if (Math.hypot(worldX - originX, worldZ - originZ) > this.reach * scale) {
						continue;
					}

					const key = shaking.size > 0 || opened.size > 0 ? spotKey({x: worldX, z: worldZ}) : null;
					const open = opened.get(key);
					const place = [
						worldX - originX, floorHeight, worldZ - originZ, scale * size, heading + (shaking.get(key) ?? 0)
					];

					for (const name of names) {
						instances.get(name).push(...place);

						if (hasLid(name)) {
							const frame = frameName(name, Math.round((open?.share ?? 0) * Frames), open?.side ?? 1);

							instances.set(frame, instances.get(frame) ?? []);
							instances.get(frame).push(...place);
						}
					}
				}
			}
		}

		for (const model of instances.keys()) {
			// the steps of opening come with their model
			if (!model.includes('@') && !this.objects.has(model)) {
				this.load(model);
			}
		}

		for (const [model, objects] of this.objects) {
			const list = instances.get(model) ?? [];

			for (const object of objects) {
				if (list.length === 0 && object.instanceCount === 0) {
					continue;
				}

				object.position.set(originX, 0, originZ);
				object.updateMatrix();
				object.updateMatrixWorld();
				object.placeInstances(list);
			}
		}
	}
}
