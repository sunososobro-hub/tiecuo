import System from "../System";
import ControlsSystem from "./ControlsSystem";
import SceneSystem from "./SceneSystem";
import TileSystem from "./TileSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelManager from "../objects/models/ModelManager";
import offerInteraction from "../world/story/Interact";
import {
	describeDoor, Door, DoorHandle, DoorKind, getDoorRotation, getShutterPose, isDoorThere, isUnderShutter, moveDoor, useDoor
} from "../world/interiors/doors";
import {describeShutter, getShownLift, isMoving, moveShutter, useShutter} from "../world/interiors/shutters";
import loadShutterModel, {ShutterModel} from "../objects/models/shutterModel";
import loadDoorFrame, {emptyDoorFrame} from "../objects/models/doorFrameModel";
import {toLinear} from "../objects/models/HouseModels";
import OldShutters from "../world/interiors/oldShutters";
import {isThreeEngine} from "../three/engineChoice";
import MathUtils from "~/lib/math/MathUtils";
import {HouseNearDistance} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

const Kinds: DoorKind[] = ['part', 'map'];
const Models: Record<DoorKind, string> = {part: 'doorPart', map: 'doorMap'};
/** Townhouses farther than this are drawn without a doorway; a bit more, so that no hole shows at the change */
const DrawDistance = HouseNearDistance + 15;

/** The longest step of a door in one frame, seconds */
const MaxStep = 0.1;
/** Numbers for each curtain: x, y, z, scale, turn, how far up, whether the small door in it is up too, linear red, green and blue */
export const CurtainRow = 10;
/** Their places are counted from a point that moves in such steps, meters: while one walks, nothing changes */
const OriginStep = 128;
const RetryAfter = 20000;

/** The curtains of the roll-up shutters, all with the same model */
export interface CurtainSet {
	/** Null until it is loaded */
	model: ShutterModel | null;
	rows: number[];
}

/** Draws the front doors, and lets the walking person use the one in front of them */
export default class DoorSystem extends System {
	private readonly objects: Map<DoorKind, GenericInstancedObject> = new Map();
	/** Around the doors of the buildings of the map; stands still while the leaf swings */
	private readonly frames: GenericInstancedObject = new GenericInstancedObject(emptyDoorFrame());
	/** Drawn by `three/shutters.ts` or, with the old engine, `oldShutters.ts`. Those with a small door in them, then the others; places from the origin, map meters */
	public readonly curtains: {origin: {x: number; z: number}; sets: CurtainSet[]} = {
		origin: {x: 0, z: 0}, sets: [{model: null, rows: []}, {model: null, rows: []}]
	};

	private oldShutters: OldShutters = null;

	public postInit(): void {
		const scene = this.systemManager.getSystem(SceneSystem);

		if (!isThreeEngine(location.search)) {
			this.oldShutters = new OldShutters(scene);
		}

		for (const kind of Kinds) {
			const object = new GenericInstancedObject(ModelManager.getEmptyModel(Models[kind]));

			ModelManager.loadExactColors(Models[kind])
				.then(model => object.setModel(model))
				.catch(e => console.error(e));

			scene.addInstancedObject(`door_${kind}`, object);
			this.objects.set(kind, object);
		}

		// Thin and against the wall: it does without a shadow
		this.frames.castsShadow = false;
		loadDoorFrame().then(model => this.frames.setModel(model)).catch(e => console.error(e));
		scene.addInstancedObject('door_frame', this.frames);

		this.curtains.sets.forEach((set, i) => this.loadCurtain(set, i === 0));
	}

	private loadCurtain(set: CurtainSet, hasDoor: boolean): void {
		loadShutterModel(hasDoor).then(model => set.model = model).catch(e => {
			console.error('No shutters, trying again', e);
			setTimeout(() => this.loadCurtain(set, hasDoor), RetryAfter);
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

		return walkState === 'walking' && !ride ? collision.findHandle(personPosition.x, personPosition.z, feetHeight) : null;
	}

	/** @param person in the coordinates of the tile, or null. @param move from there to the origin of the curtains */
	private updateShutter(door: Door, deltaTime: number, person: {x: number; z: number} | null, move: {x: number; z: number}): void {
		const {shutter, state} = door;
		const isBlocked = isMoving(shutter) && person !== null && isUnderShutter(door, person.x, person.z);

		moveShutter(shutter, state, deltaTime, isBlocked);

		const {rows} = this.curtains.sets[shutter.hasDoor ? 0 : 1];
		const {x, z, turn} = getShutterPose(door);

		rows.push(x + move.x, door.floorHeight, z + move.z, door.scale, turn, getShownLift(shutter), isMoving(shutter) ? 1 : 0, ...toLinear(shutter.color));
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
		const instances: Record<DoorKind, number[]> = {part: [], map: []};
		const frames: number[] = [];
		const {origin, sets} = this.curtains;

		Object.assign(origin, {x: Math.round(x / OriginStep) * OriginStep, z: Math.round(z / OriginStep) * OriginStep});
		sets.forEach(set => set.rows.length = 0);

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

					if (!isDoorThere(door)) {
						continue;
					}
				}

				if (door.kind === 'map') {
					// In the middle of the doorway, on the face of the wall
					frames.push(
						door.x + tileX - originX, door.floorHeight, door.z + tileZ - originZ, door.scale,
						Math.atan2(-door.inX, -door.inZ)
					);
				}

				instances[door.kind].push(
					door.hingeX + tileX - originX, door.floorHeight, door.hingeZ + tileZ - originZ, door.scale, getDoorRotation(door)
				);
			}
		}

		const placed: [GenericInstancedObject, number[]][] = [
			...[...this.objects].map(([kind, object]): [GenericInstancedObject, number[]] => [object, instances[kind]]),
			[this.frames, frames]
		];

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
