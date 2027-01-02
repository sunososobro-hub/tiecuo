import System from "../System";
import SceneSystem from "./SceneSystem";
import ControlsSystem from "./ControlsSystem";
import GenericInstancedObject from "../objects/GenericInstancedObject";
import ModelLibrary from "../world/ModelLibrary";
import HandPose from "../world/hands/handPose";
import getHandModel, {splitModel} from "../world/hands/handModel";
import parseGLB from "../objects/models/parseGLB";
import PeopleSystem from "./PeopleSystem";
import getHeldPose, {HandShape, getHandFile, HeldFiles, getMounts, setMounts} from "../world/hands/heldWeapon";
import {ArmKind} from "../../lib/game/arms";
import {isAutomatic, isGun} from "../../lib/game/fight";
import Menu from "../menu/menuState";
import {RunSpeed} from "../controls/walkSpeed";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import Mat4 from "~/lib/math/Mat4";

const OpenHandRoughness = 0.8;
const MaxDeltaTime = 0.1;

/** A piece of a hand: drawn by the GBufferPass with a projection of its own, never by the shadow pass */
export interface HandPart {
	object: GenericInstancedObject;
	side: number;
	/** A piece of this weapon, held by the hand of that side */
	arm?: ArmKind;
	/** It is the magazine of that weapon */
	isMagazine?: boolean;
	/** Or a piece of the hand in this shape */
	shape?: HandShape;
	/** 0 a mirror, 1 chalk */
	roughness: number;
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
	private readonly asked: Set<string> = new Set();
	private readonly skins: Map<string, ImageBitmap> = new Map();
	/** The fire at the muzzle: where, seen from the eyes, and how bright, 0 to 1 */
	public flash: {matrix: Mat4; strength: number} = null;
	/** Where the empty cases come out, and how many shots there have been: three/hands.ts throws one for each new one */
	public port: Mat4 = null;
	/** The gun moves the eyes, not only the picture */
	public isLiftingView: boolean = false;
	/** The pieces of a weapon, once they have come */
	public weaponParts(arm: ArmKind): HandPart[] {
		return this.parts.filter(part => part.arm === arm);
	}

	public get shots(): number {
		return this.swings;
	}

	public postInit(): void {
	}

	/** Loaded with the first step on the street. Without the library there are no hands, the rest goes on */
	private async load(): Promise<void> {
		this.isLoading = true;

		try {
			await this.loadHand('open');
		} catch (e) {
			console.warn('No hands: the model library is not available', e);
		}
	}

	/** What is held, and the hands that close around it: only once it is held for the first time */
	private require(held: ArmKind): void {
		const {right, left} = getHeldPose(held, Infinity, [0, 0, 0], 1);

		for (const shape of [right.shape, left?.shape]) {
			if (shape && !this.asked.has(shape)) {
				this.asked.add(shape);
				this.loadHand(shape).catch(e => console.warn(`No hand to ${shape}`, e));
			}
		}

		// a weapon that does not come leaves the hand empty
		if (!this.asked.has(held)) {
			this.asked.add(held);
			this.loadWeapon(held).catch(e => console.warn(`No model for ${held}`, e));
		}
	}

	private static createWhite(): Promise<ImageBitmap> {
		return createImageBitmap(new ImageData(new Uint8ClampedArray(4 * 4 * 4).fill(255), 4, 4));
	}

	private addPart(model: ModelSourceBuffers, picture: ImageBitmap, part: Omit<HandPart, 'object' | 'matrix' | 'matrixPrev'>): void {
		const object = new GenericInstancedObject(model);

		object.picture = picture;
		object.setInstancesInterleavedBuffer(new Float32Array([0, 0, 0, 1, 0]));
		this.systemManager.getSystem(SceneSystem).objects.wrapper.add(object);
		this.parts.push({object, ...part, matrix: null, matrixPrev: null});
	}

	private async loadHand(shape: HandShape): Promise<void> {
		const file = getHandFile(shape, Menu.mode === 'infect');

		if (!file) {
			return;
		}

		const hand = parseGLB(await ModelLibrary.loadRemote(file));

		for (const {start, count, image, imageURI} of hand.parts) {
			// the skin is a file beside the model in the library (`../tex/…`), the same one for every shape
			const path = imageURI && new URL(imageURI, `file:///${file}`).pathname.slice(1);
			let picture = this.skins.get(path);

			if (!picture) {
				const bytes = image?.bytes ?? (path && await ModelLibrary.loadRemote(path));
				picture = bytes ?
					await createImageBitmap(new Blob([bytes], {type: image?.type}), {premultiplyAlpha: 'none'}) :
					await HandsSystem.createWhite();

				if (path) {
					this.skins.set(path, picture);
				}
			}

			for (const side of [1, -1]) {
				this.addPart(getHandModel(hand, start, count, side), picture, {side, shape, roughness: OpenHandRoughness});
			}
		}
	}

	private async loadWeapon(arm: ArmKind): Promise<void> {
		const {file, code} = HeldFiles[arm];
		const weapon = parseGLB(await ModelLibrary.loadRemote(file));

		// the mounts travel inside the model; its line in the config can say otherwise (#525)
		setMounts(arm, {...weapon.sockets, ...ModelLibrary.getSockets(code)});

		for (const {start, count, image, material: {roughness}} of weapon.parts) {
			const picture = image ?
				await createImageBitmap(new Blob([image.bytes], {type: image.type}), {premultiplyAlpha: 'none'}) :
				await HandsSystem.createWhite();

			const model = getHandModel(weapon, start, count, 1);
			const {magazine} = getMounts(arm);

			if (!magazine) {
				this.addPart(model, picture, {side: 1, arm, roughness});
				continue;
			}

			const [rest, loose] = splitModel(model, magazine);

			this.addPart(rest, picture, {side: 1, arm, roughness});
			this.addPart(loose, picture, {side: 1, arm, roughness, isMagazine: true});
		}
	}

	/** Down by the sides, out of the picture: while worshipping (#1033) */
	public isAway: boolean = false;

	public update(deltaTime: number): void {
		const {objects} = this.systemManager.getSystem(SceneSystem);
		const controls = this.systemManager.getSystem(ControlsSystem);
		const {x, z} = objects.camera.position;
		const people = this.systemManager.getSystem(PeopleSystem);
		// on an ordinary day nobody walks down the street with their fists up (#1148)
		const isAtRest = people.survival !== null && !people.held && people.swings === 0;
		// nor in a picture that is taken (#1405)
		const isShown = controls.isFirstPerson && !this.isAway && !controls.navigator.lens && !isAtRest;

		if (!isShown) {
			// the body seen from behind holds the same gun (#592)
			if (isGun(people.held) && controls.walkState === 'walking') {
				this.require(people.held);
			}

			objects.hands = [];
			this.flash = null;
			this.port = null;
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

		this.pose.hold(people.held);
		this.pose.isReloading = people.isReloading;
		this.pose.reload = people.reloadShare;
		this.pose.aim = people.aim;
		this.isLiftingView = isAutomatic(people.held);

		if (people.held) {
			this.require(people.held);
		}

		if (this.swings !== people.swings) {
			this.swings = people.swings;
			this.pose.throwPunch(Menu.mode === 'infect');
		}

		const arms = this.pose.update(step, speed, controls.walkPitch, objects.camera.aspect);
		const held = this.pose.getHeld(objects.camera.aspect);
		const hasShape = (shape: HandShape): boolean => this.parts.some(part => part.shape === shape);
		const matrices: Map<HandPart, Mat4> = new Map();

		for (const part of this.parts) {
			const {side, shape, arm} = part;

			if (arm) {
				const matrix = part.isMagazine ? held?.magazine : held?.weapon;

				if (matrix && arm === people.held) {
					matrices.set(part, matrix);
				}

				continue;
			}

			const hand = held && (side > 0 ? held.right : held.left);
			// the open hand stands in for one that closes until that has come
			const isClosed = hand && hasShape(hand.shape);

			if (shape === (isClosed ? hand.shape : 'open')) {
				matrices.set(part, isClosed ? hand.matrix : arms.find(one => one.side === side).matrix);
			}
		}

		this.flash = held?.flash ? {matrix: held.muzzle, strength: held.flash} : null;
		this.port = held?.port ?? null;
		const shown = Array.from(matrices.keys());

		for (const part of shown) {
			const matrix = matrices.get(part);
			// Coming into view, nothing has moved yet
			part.matrixPrev = objects.hands.includes(part) ? part.matrix : matrix;
			part.matrix = matrix;
		}

		this.lastPosition = {x, z};
		objects.hands = shown;
	}
}
