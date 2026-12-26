import System from "../System";
import ControlsSystem from "./ControlsSystem";
import SceneSystem from "./SceneSystem";
import TileSystem from "./TileSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelManager from "../objects/models/ModelManager";
import getActionDock, {ActionDock} from "../world/story/ActionDock";
import {describeDoor, DoorKind, getDoorRotation, moveDoor, useDoor} from "../world/interiors/doors";
import MathUtils from "~/lib/math/MathUtils";
import {HouseNearDistance} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

const Kinds: DoorKind[] = ['part', 'map'];
const Models: Record<DoorKind, string> = {part: 'doorPart', map: 'doorMap'};
/** Townhouses farther than this are drawn without a doorway; a bit more, so that no hole shows at the change */
const DrawDistance = HouseNearDistance + 15;

/** Draws the front doors, and lets the walking person use the one in front of them */
export default class DoorSystem extends System {
	private readonly objects: Map<DoorKind, GenericInstancedObject> = new Map();
	private dock: ActionDock = null;

	public postInit(): void {
		const scene = this.systemManager.getSystem(SceneSystem);

		for (const kind of Kinds) {
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(Models[kind]));

			ModelManager.loadExactColors(Models[kind])
				.then(model => object.setModel(model))
				.catch(e => console.error(e));

			scene.addInstancedObject(`door_${kind}`, object);
			this.objects.set(kind, object);
		}

		this.dock = getActionDock();
	}

	private pressHandle(): void {
		const door = this.findDoor();

		if (door) {
			useDoor(door.state);
		}
	}

	private findDoor(): ReturnType<ControlsSystem['collision']['findDoor']> {
		const {collision, walkState, personPosition, feetHeight} = this.systemManager.getSystem(ControlsSystem);

		return walkState === 'walking' ? collision.findDoor(personPosition.x, personPosition.z, feetHeight) : null;
	}

	public update(deltaTime: number): void {
		const {collision} = this.systemManager.getSystem(ControlsSystem);

		// Made with the camera, in the first update of the controls
		if (!collision) {
			return;
		}

		const {x, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;
		const originX = Math.round(x);
		const originZ = Math.round(z);
		const reach = DrawDistance * MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const instances: Record<DoorKind, number[]> = {part: [], map: []};

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			const [tileX, tileZ] = [tile.position.x, tile.position.z];

			for (const door of collision.getDoors(tile)) {
				// The solid self of a map building is gone once it is opened, so its door is never left out
				if (door.kind === 'part' && Math.hypot(door.x + tileX - x, door.z + tileZ - z) > reach) {
					continue;
				}

				moveDoor(door.state, Math.min(0.1, deltaTime || 0));
				instances[door.kind].push(
					door.hingeX + tileX - originX, door.floorHeight, door.hingeZ + tileZ - originZ, door.scale, getDoorRotation(door)
				);
			}
		}

		for (const [kind, object] of this.objects) {
			if (instances[kind].length === 0 && object.instanceCount === 0) {
				continue;
			}

			object.position.set(originX, 0, originZ);
			object.updateMatrix();
			object.updateMatrixWorld();
			object.setInstancesInterleavedBuffer(new Float32Array(instances[kind]));
		}

		const door = this.findDoor();
		this.dock.show('E', door && describeDoor(door.state), () => this.pressHandle());
	}
}
