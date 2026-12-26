import System from "../System";
import SceneSystem from "./SceneSystem";
import ControlsSystem from "./ControlsSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelLibrary from "../world/ModelLibrary";
import HandPose from "../world/hands/handPose";
import getHandModel from "../world/hands/handModel";
import parseGLB from "../objects/models/parseGLB";
import PeopleSystem from "./PeopleSystem";
import {getHeldMatrix, HeldFiles} from "../world/hands/heldWeapon";
import {ArmKind, ArmKinds} from "../../lib/game/arms";
import {RunSpeed} from "../controls/walkSpeed";
import Mat4 from "~/lib/math/Mat4";

const File = 'styles/modern/realistic/characters/hands_human.glb';
const MaxDeltaTime = 0.1;

/** A piece of a hand: drawn by the GBufferPass with a projection of its own, never by the shadow pass */
export interface HandPart {
	object: GenericInstancedObject;
	side: number;
	/** A piece of this weapon, held by the hand of that side */
	arm?: ArmKind;
	/** From the hand to the eyes, in this frame and in the last one */
	matrix: Mat4;
	matrixPrev: Mat4;
}

/** The player's own hands, seen while walking in the trial area */
export default class HandsSystem extends System {
	private parts: HandPart[] = [];
	private isLoading: boolean = false;
	private readonly pose: HandPose = new HandPose();
	private lastPosition: {x: number; z: number} = null;
	private readonly isMotionReduced: boolean = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	private swings: number = 0;

	public postInit(): void {
	}

	/** Loaded with the first step on the street. Without the library there are no hands, the rest goes on */
	private async load(): Promise<void> {
		this.isLoading = true;

		try {
			const hand = parseGLB(await ModelLibrary.loadNewest(File));
			const white = await createImageBitmap(new ImageData(new Uint8ClampedArray(4 * 4 * 4).fill(255), 4, 4));
			const parts: HandPart[] = [];

			for (const {start, count, image, imageURI} of hand.parts) {
				// the skin is a file beside the model in the library (`../tex/…`)
				const bytes = image?.bytes ??
					(imageURI && await ModelLibrary.loadNewest(new URL(imageURI, `file:///${File}`).pathname.slice(1)));
				const picture = bytes ?
					await createImageBitmap(new Blob([bytes], {type: image?.type}), {premultiplyAlpha: 'none'}) :
					white;

				for (const side of [1, -1]) {
					const object = new GenericInstancedObject(getHandModel(hand, start, count, side));
					object.picture = picture;
					object.setInstancesInterleavedBuffer(new Float32Array([0, 0, 0, 1, 0]));
					this.systemManager.getSystem(SceneSystem).objects.wrapper.add(object);
					parts.push({object, side, matrix: null, matrixPrev: null});
				}
			}

			this.parts = parts;

			// a weapon that does not come leaves the hand empty
			for (const kind of ArmKinds) {
				this.loadWeapon(kind, white).catch(e => console.warn(`No model for ${kind}`, e));
			}
		} catch (e) {
			console.warn('No hands: the model library is not available', e);
		}
	}

	private async loadWeapon(arm: ArmKind, white: ImageBitmap): Promise<void> {
		const weapon = parseGLB(await ModelLibrary.loadNewest(HeldFiles[arm].file));

		for (const {start, count, image} of weapon.parts) {
			const object = new GenericInstancedObject(getHandModel(weapon, start, count, 1));
			object.picture = image ?
				await createImageBitmap(new Blob([image.bytes], {type: image.type}), {premultiplyAlpha: 'none'}) :
				white;
			object.setInstancesInterleavedBuffer(new Float32Array([0, 0, 0, 1, 0]));
			this.systemManager.getSystem(SceneSystem).objects.wrapper.add(object);
			this.parts.push({object, side: 1, arm, matrix: null, matrixPrev: null});
		}
	}

	public update(deltaTime: number): void {
		const {objects} = this.systemManager.getSystem(SceneSystem);
		const controls = this.systemManager.getSystem(ControlsSystem);
		const {x, z} = objects.camera.position;
		const isShown = controls.isFirstPerson;

		if (!isShown) {
			objects.hands = [];
			this.lastPosition = null;
			this.pose.reset();
			return;
		}

		if (!this.isLoading) {
			this.load();
		}

		const step = Math.min(MaxDeltaTime, deltaTime || 0);
		const moved = this.lastPosition ? Math.hypot(x - this.lastPosition.x, z - this.lastPosition.z) : 0;
		const speed = step > 0 && !this.isMotionReduced ? Math.min(RunSpeed, moved / step) : 0;
		const people = this.systemManager.getSystem(PeopleSystem);

		if (this.swings !== people.swings) {
			this.swings = people.swings;
			this.pose.throwPunch();
		}

		const arms = this.pose.update(step, speed, controls.walkPitch, objects.camera.aspect);
		// Coming back into view, nothing has moved yet
		const shown = this.parts.filter(({arm}) => !arm || arm === people.held);

		for (const part of shown) {
			const hand = arms.find(({side}) => side === part.side).matrix;
			const matrix = part.arm ? getHeldMatrix(hand, part.arm, this.pose.jab) : hand;
			// Coming into view, nothing has moved yet
			part.matrixPrev = objects.hands.includes(part) ? part.matrix : matrix;
			part.matrix = matrix;
		}

		this.lastPosition = {x, z};
		objects.hands = shown;
	}
}
