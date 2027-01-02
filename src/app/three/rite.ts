import * as THREE from 'three/webgpu';
import {parseReserved} from "~/app/three/sceneryModels";
import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem from "~/app/systems/HandsSystem";
import PeopleSystem from "~/app/systems/PeopleSystem";
import PlayPanel, {Card, Choice, Leave} from "~/app/world/play/PlayPanel";
import {getLot, loadLots} from "~/app/three/lots";
import playSound, {PlaySound} from "~/app/three/playSounds";
import type {ThreeContext} from "~/app/three/parts";
import {IslandScale} from "~/lib/scenery/island";
import {TempleConfig} from "~/lib/scenery/temple";
import {drawLot, getTurn, Jiao, JiaoWords, throwJiao} from "~/lib/scenery/worship";

// What is done before a god, the same at the great hall (#1033) and at every small temple of the island (#1194): bowing, moon blocks
// and lots. Whoever worships is held on the spot, looking up at the statue, until they go

/** Radians: looking down at the blocks, and while bowing */
const LookDown = 0.62;
const Bow = 0.55;
/** One bow: seconds down, and up again */
const BowDown = 0.9;
const BowUp = 0.6;
const TossSeconds = 1;
const ShakeSeconds = 1.6;
/** Moon blocks are drawn a little larger than they are, to be read on a phone */
const BlockScale = 1.6;
const Across = Math.PI / 2;

/** Where one stands for it, in map units, and what is there. `yaw` as `walkYaw` */
export interface RitePlace {
	name: string;
	x: number;
	z: number;
	/** Of the floor under the feet */
	y: number;
	yaw: number;
	/** Looking at the statue, radians: less than 0 is up */
	pitch: number;
	/** How far ahead the blocks land, and how high that is over the floor. Meters */
	ahead: number;
	cushion: number;
	/** A set of lots */
	lot?: string;
	/** The god is asked whether it is the right one, before it is read */
	asks?: boolean;
	/** What can be done besides `kneel`, `jiao` and `lot`, which are known here */
	choices: Choice[];
	/** The rest of the choices. What it returns goes on until it gives false; `null` is done at once */
	run(choice: string): Act | null;
	/** After a throw, instead of the words for it */
	answer?(result: Jiao): string[] | null;
	left?(): void;
}

/** What goes on now, told how long it has: false when it is over */
export type Act = (seconds: number) => boolean;

/** Only one thing is done at a time on the island: who does it */
export const engaged: {by: string | null} = {by: null};

export interface Rite {
	readonly place: RitePlace | null;
	readonly panel: PlayPanel;
	prepare(): Promise<void>;
	enter(place: RitePlace): void;
	leave(): void;
	/** A throw that the one who asks has a say in */
	toss(result?: Jiao): Act;
	sound(name: keyof typeof TempleConfig.worship.sounds, after?: number): void;
	/** Where one looks, radians up and down */
	look(pitch: number): void;
	/** One does something by oneself, outside of the buttons */
	begin(act: Act): void;
	update(deltaTime: number): void;
}

let panel: PlayPanel = null;

/** The page has one */
export const getPanel = (): PlayPanel => panel ??= new PlayPanel();

let only: Rite = null;

/** The great hall and the rest of the island share it */
export default function getRite(context: ThreeContext): Rite {
	return only ??= createRite(context);
}

function createRite(context: ThreeContext): Rite {
	const {systemManager} = context;
	const {sounds} = TempleConfig.worship;
	const controls = (): ControlsSystem => systemManager.getSystem(ControlsSystem);
	// its own -z is straight ahead
	const stage = new THREE.Group();
	let blocks: any[] = null;
	let tube: any = null;
	let preparing: Promise<void> = null;
	let at: RitePlace = null;
	let act: Act = null;
	let actTime = 0;
	let pitch = 0;
	let wasThirdPerson = false;
	/** A lot that is drawn and not yet read */
	let drawn: Card = null;
	let reading: Card = null;
	let isAnswered = false;

	const load = async (): Promise<void> => {
		const {files} = TempleConfig;
		const [block, lots] = await Promise.all([parseReserved('temple', files.jiaoBlock.file), parseReserved('temple', files.lotTube.file)]);

		blocks = [block, block.clone()];
		tube = lots;

		for (const object of [...blocks, tube]) {
			object.scale.setScalar(object === tube ? 1 : BlockScale);
			object.visible = false;
			stage.add(object);
		}

		stage.scale.setScalar(IslandScale);
		await context.warmup.prepare(stage);
		context.world.add(stage);
	};

	const sound: Rite['sound'] = (name, after = 0) => playSound(controls(), sounds[name] as PlaySound, after);

	const begin = (next: Act | null): void => {
		act = next;
		actTime = 0;
		getPanel().setBusy(next !== null);
	};

	const stop = (): void => {
		begin(null);
		controls().setCrouchToggled(false);

		if (tube) {
			tube.visible = false;
		}
	};

	/** Nobody near talks in between while one worships */
	const hush = (isHushed: boolean): void => {
		const {folk} = systemManager.getSystem(PeopleSystem);

		if (folk) {
			folk.isHushed = isHushed;
		}
	};

	const leave = (): void => {
		if (!at) {
			return;
		}

		const {left} = at;

		stop();
		blocks.forEach(block => block.visible = false);
		getPanel().close();
		controls().setHeld(false);
		systemManager.getSystem(HandsSystem).isAway = false;
		hush(false);

		if (wasThirdPerson && !controls().isThirdPerson) {
			controls().toggleThirdPerson();
		}

		at = null;
		drawn = reading = null;
		engaged.by = null;
		left?.();
	};

	const toss = (wanted?: Jiao): Act => {
		let thrown = throwJiao(Math.random);

		while (wanted && thrown.result !== wanted) {
			thrown = throwJiao(Math.random);
		}

		const {result, flatUp} = thrown;
		const {ahead, cushion} = at;
		const thickness = TempleConfig.files.jiaoBlock.size[1] * BlockScale;
		const lands = blocks.map((block, i) => ({
			x: i ? 0.22 : -0.22,
			z: -ahead + (Math.random() - 0.5) * 0.15,
			// the flat side of the model is underneath
			y: cushion + (flatUp[i] ? thickness : 0),
			flip: flatUp[i] ? Math.PI : 0,
			turn: (Math.random() - 0.5) * 0.9 + (i ? -0.3 : 0.3)
		}));
		let said = false;

		blocks.forEach(block => block.visible = true);
		pitch = Math.max(LookDown, Math.atan2(1.5, ahead) * 0.9);
		sound('jiao', TossSeconds);
		sound('jiao', TossSeconds + 0.12);

		return seconds => {
			const share = Math.min(1, seconds / TossSeconds);

			blocks.forEach((block, i) => {
				const land = lands[i];
				const from = {x: i ? 0.1 : -0.1, y: 1.2, z: -0.45};

				block.position.set(
					from.x + (land.x - from.x) * share,
					from.y + (land.y - from.y) * share * share + Math.sin(share * Math.PI) * 0.45,
					from.z + (land.z - from.z) * share
				);
				block.rotation.set(land.flip + (1 - share) * Math.PI * (4 + i), land.turn, 0);
			});

			if (share === 1 && !said) {
				said = true;

				const [words, small] = at.answer?.(result) ?? (drawn ? hearLot(result) : [JiaoWords[result]]);

				getPanel().say(words, small, true);
			}

			return seconds < TossSeconds + 0.3;
		};
	};

	const offerChoices = (): void => getPanel().open(at.name, drawn ? [['jiao', '擲筊請示'], ['read', '直接看籤']] : at.choices, choose);

	/** The god says whether it is the right lot */
	const hearLot = (result: Jiao): string[] => {
		reading = result === 'sheng' ? drawn : null;
		drawn = null;
		isAnswered = true;

		return result === 'sheng' ? ['聖筊！允准此籤'] : [`${result === 'xiao' ? '笑筊' : '陰筊'}，此籤未准`, '請再求一次籤'];
	};

	const shake = (): Act => {
		const {lot} = at;
		const coming = loadLots();
		let card: ReturnType<typeof getLot> = null;

		coming.then(lots => card = getLot(lots, lot, drawLot(Math.random, lots.sets[lot].said.length)))
			.catch(e => console.error('No lots', e));
		tube.visible = true;
		pitch = 0.35;

		for (let i = 0; i < 6; i++) {
			sound('lot', 0.2 + i * 0.22);
		}

		return seconds => {
			const swing = Math.sin(seconds * 26) * 0.22 * Math.sin(Math.min(1, seconds / ShakeSeconds) * Math.PI);

			tube.position.set(swing * 0.3, 1.05, -0.9);
			tube.rotation.z = swing;

			// the lots may come slower than that
			if (seconds < ShakeSeconds || !card && seconds < ShakeSeconds * 5) {
				return true;
			}

			tube.visible = false;

			if (card && at.asks) {
				drawn = card;
				pitch = at.pitch;
				offerChoices();
				getPanel().say(card.title.split('　').slice(1).join('　'), '擲筊請示，聖筊即為此籤；也可以直接看籤', true);
			} else if (card) {
				getPanel().show(card);
			} else {
				getPanel().say('籤筒空了，等一下再來求');
			}

			return false;
		};
	};

	const bow = (): Act => (seconds => {
		const one = BowDown + BowUp;

		if (seconds >= one * 3) {
			controls().setCrouchToggled(false);
			pitch = at.pitch;
			getPanel().say('拜了三拜', '', true);
			return false;
		}

		const isDown = seconds % one < BowDown;

		controls().setCrouchToggled(isDown);
		pitch = isDown ? Bow : at.pitch;
		return true;
	});

	const choose = (choice: string): void => {
		if (choice === Leave) {
			leave();
			return;
		}

		stop();
		getPanel().hideCard();
		getPanel().say('');
		blocks.forEach(block => block.visible = false);
		pitch = at.pitch;

		if (choice === 'read') {
			getPanel().show(drawn);
			drawn = null;
			offerChoices();
			return;
		}

		const known: Record<string, () => Act> = {kneel: bow, jiao: () => toss(), lot: shake};
		const next = known[choice]?.() ?? at.run(choice);

		if (next) {
			begin(next);
		}
	};

	return {
		get place(): RitePlace | null {
			return at;
		},
		get panel(): PlayPanel {
			return getPanel();
		},
		prepare(): Promise<void> {
			if (!preparing) {
				preparing = load();
				preparing.catch(() => preparing = null);
			}

			return preparing;
		},
		enter(place): void {
			at = place;
			engaged.by = place.name;
			wasThirdPerson = controls().isThirdPerson;

			if (wasThirdPerson) {
				controls().toggleThirdPerson();
			}

			controls().setHeld(true);
			systemManager.getSystem(HandsSystem).isAway = true;
			hush(true);
			pitch = place.pitch;
			stage.position.set(place.x, place.y, place.z);
			stage.rotation.y = -place.yaw - Across;

			if (document.pointerLockElement) {
				document.exitPointerLock();
			}

			getPanel().say('');
			getPanel().open(place.name, place.choices, choose);
		},
		leave, toss, sound, begin,
		look(value): void {
			pitch = value;
		},
		update(deltaTime): void {
			if (!at) {
				return;
			}

			const system = controls();
			const person = system.personPosition;

			// pushing the stick or a walking key is leaving, as is being somewhere else all at once
			if (system.feetHeight === null || system.isBusy || system.isPushing && !getPanel().isReading || Math.hypot(person.x - at.x, person.z - at.z) > 4) {
				leave();
				return;
			}

			const share = 1 - Math.exp(-6 * deltaTime);

			system.nudgeTo(person.x + (at.x - person.x) * share, person.z + (at.z - person.z) * share);
			system.turnView(getTurn(system.walkYaw, at.yaw) * share, (pitch - system.walkPitch) * share);

			if (act) {
				actTime += deltaTime;

				const now = act;

				if (!now(actTime) && act === now) {
					begin(null);

					if (isAnswered) {
						isAnswered = false;
						offerChoices();

						if (reading) {
							getPanel().show(reading);
							reading = null;
						}
					}
				}
			}
		}
	};
}
