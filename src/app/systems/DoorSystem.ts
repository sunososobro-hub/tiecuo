import System from "../System";
import ControlsSystem from "./ControlsSystem";
import SceneSystem from "./SceneSystem";
import TileSystem from "./TileSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelManager from "../objects/models/ModelManager";
import offerInteraction from "../world/story/Interact";
import {
	describeDoor, Door, DoorHandle, getDoorRotation, getShutterPose, isUnderShutter, moveDoor, useDoor
} from "../world/interiors/doors";
import {describeShutter, getShownLift, isMoving, moveShutter, useShutter} from "../world/interiors/shutters";
import loadShutterModel, {ShutterModel} from "../objects/models/shutterModel";
import loadDoorFrame, {emptyDoorFrame} from "../objects/models/doorFrameModel";
import {toLinear} from "../objects/models/HouseModels";
import OldShutters from "../world/interiors/oldShutters";
import {isThreeEngine} from "../three/engineChoice";
import MathUtils from "~/lib/math/MathUtils";
import {HouseNearDistance} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

/** Townhouses farther than this are drawn without a doorway; a bit more, so that no hole shows at the change */
const DrawDistance = HouseNearDistance + 15;

/** The longest step of a door in one frame, seconds */
const MaxStep = 0.1;
/** Numbers for each curtain: x, y, z, scale, turn, how far up, linear red, green and blue, and 1 for one that hangs askew */
export const CurtainRow = 10;
/** Their places are counted from a point that moves in such steps, meters: while one walks, nothing changes */
const OriginStep = 128;
const RetryAfter = 20000;

/** The curtains of the roll-up shutters, all with the same model */
export interface CurtainSet {
	origin: {x: number; z: number};
	/** Null until it is loaded */
	model: ShutterModel | null;
	rows: number[];
}

/** Draws the front doors, and lets the walking person use the one in front of them */
export default class DoorSystem extends System {
	/** The leaves in the doorways of the buildings of the map. The townhouses have shutters, no doors (#1203) */
	private readonly leaves: GenericInstancedObject = new GenericInstancedObject(ModelManager.getEmptyModel('doorMap'));
	/** Around the doors of the buildings of the map; stands still while the leaf swings */
	private readonly frames: GenericInstancedObject = new GenericInstancedObject(emptyDoorFrame());
	/** Drawn by `three/shutters.ts` or, with the old engine, `oldShutters.ts`. Places from the origin, map meters */
	public readonly curtains: CurtainSet = {origin: {x: 0, z: 0}, model: null, rows: []};

	private oldShutters: OldShutters = null;

	public postInit(): void {
		const scene = this.systemManager.getSystem(SceneSystem);

		if (!isThreeEngine(location.search)) {
			this.oldShutters = new OldShutters(scene);
		}

		ModelManager.loadExactColors('doorMap').then(model => this.leaves.setModel(model)).catch(e => console.error(e));
		scene.addInstancedObject('door_map', this.leaves);

		// Thin and against the wall: it does without a shadow
		this.frames.castsShadow = false;
		loadDoorFrame().then(model => this.frames.setModel(model)).catch(e => console.error(e));
		scene.addInstancedObject('door_frame', this.frames);

		this.loadCurtain();
	}

	private loadCurtain(): void {
		loadShutterModel().then(model => this.curtains.model = model).catch(e => {
			console.error('No shutters, trying again', e);
			setTimeout(() => this.loadCurtain(), RetryAfter);
		});
	}

	private pressHandle(): void {
		const handle = this.findHandle();

		if (handle?.isShutter) {
			const sound = useShutter(handle.door.shutter, handle.door.state);

			this.systemManager.getSystem(ControlsSystem).playDoorSound(`shutter_${sound}`);
		} else if (handle) {
			const wasOpen = handle.door.state.isOpen;
			useDoor(handle.door.state);

			if (handle.door.state.isOpen && !wasOpen) {
				this.systemManager.getSystem(ControlsSystem).playDoorSound('door_creak');
			} else if (!handle.door.state.isOpen && wasOpen) {
				this.systemManager.getSystem(ControlsSystem).playDoorSound('door_slam');
			}
		}
	}

	private findHandle(): DoorHandle | null {
		const {collision, walkState, personPosition, feetHeight, ride} = this.systemManager.getSystem(ControlsSystem);

		const handle = walkState === 'walking' && !ride ? collision.findHandle(personPosition.x, personPosition.z, feetHeight) : null;

		return handle?.door.state.isBroken ? null : handle;
	}

	/** @param person in the coordinates of the tile, or null. @param move from there to the origin of the curtains */
	private updateShutter(door: Door, deltaTime: number, person: {x: number; z: number} | null, move: {x: number; z: number}): void {
		const {shutter, state} = door;
		const isBlocked = isMoving(shutter) && person !== null && isUnderShutter(door, person.x, person.z);

		moveShutter(shutter, state, deltaTime, isBlocked);

		const {x, z, turn} = getShutterPose(door);

		this.curtains.rows.push(x + move.x, door.floorHeight, z + move.z, door.scale, turn, getShownLift(shutter), ...toLinear(shutter.color), shutter.isTorn ? 1 : 0);
	}

	public update(deltaTime: number): void {
		const {collision, walkState, personPosition} = this.systemManager.getSystem(ControlsSystem);
		const step = Math.min(MaxStep, deltaTime || 0);

		// Made with the camera, in the first update of the controls
		if (!collision) {
			return;
		}

		const {x, z} = this.systemManager.getSystem(SceneSystem).objects.camera.position;
		const originX = Math.round(x);
		const originZ = Math.round(z);
		const reach = DrawDistance * MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(x, z).lat);
		const leaves: number[] = [];
		const frames: number[] = [];
		const {origin, rows: curtains} = this.curtains;

		Object.assign(origin, {x: Math.round(x / OriginStep) * OriginStep, z: Math.round(z / OriginStep) * OriginStep});
		curtains.length = 0;

		for (const tile of this.systemManager.getSystem(TileSystem).tiles.values()) {
			const [tileX, tileZ] = [tile.position.x, tile.position.z];
			const person = walkState === 'walking' ? {x: personPosition.x - tileX, z: personPosition.z - tileZ} : null;

			for (const door of collision.getDoors(tile)) {
				// The solid self of a map building is gone once it is opened, so its door is never left out
				if (door.kind === 'part' && Math.hypot(door.x + tileX - x, door.z + tileZ - z) > reach) {
					continue;
				}

				moveDoor(door.state, step);

				if (door.shutter) {
					this.updateShutter(door, step, person, {x: tileX - origin.x, z: tileZ - origin.z});
					continue;
				}

				// In the middle of the doorway, on the face of the wall
				frames.push(
					door.x + tileX - originX, door.floorHeight, door.z + tileZ - originZ, door.scale,
					Math.atan2(-door.inX, -door.inZ)
				);
				leaves.push(
					door.hingeX + tileX - originX, door.floorHeight, door.hingeZ + tileZ - originZ, door.scale, getDoorRotation(door)
				);
			}
		}

		const placed: [GenericInstancedObject, number[]][] = [[this.leaves, leaves], [this.frames, frames]];

		for (const [object, rows] of placed) {
			if (rows.length === 0 && object.instanceCount === 0) {
				continue;
			}

			object.position.set(originX, 0, originZ);
			object.updateMatrix();
			object.updateMatrixWorld();
			object.placeInstances(rows);
		}

		this.oldShutters?.update(this.curtains);

		// the dead have no hand for a handle: they throw themselves against it (#810, world/infection/DoorBash.ts)
		const handle = document.documentElement.classList.contains('is-infect') ? null : this.findHandle();
		const label = handle && (handle.isShutter ? describeShutter(handle.door.shutter, handle.door.state) : describeDoor(handle.door.state));

		const controls = this.systemManager.getSystem(ControlsSystem);
		const me = controls.personPosition;
		offerInteraction('door', handle && {label, x: handle.x, z: handle.z, run: (): void => this.pressHandle()},
			{x: me.x, z: me.z, yaw: controls.walkYaw});
	}
}
