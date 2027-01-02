import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem from "~/app/systems/HandsSystem";
import PeopleSystem from "~/app/systems/PeopleSystem";
import offerInteraction from "~/app/world/story/Interact";
import WorshipPanel, {Choice} from "~/app/world/temple/WorshipPanel";
import createSmoke, {Smoke} from "~/app/three/templeSmoke";
import type {ThreeContext} from "~/app/three/parts";
import {fromTemple, TempleConfig, TemplePose, toTemple} from "~/lib/scenery/temple";
import {Deity, drawLot, getNearDeity, getTurn, JiaoWords, throwJiao} from "~/lib/scenery/worship";

// Worshipping at the temple of the island (#1033): incense, bowing, moon blocks and lots, before any of the four

/** Meters in front of the cushion's middle where one stands */
const StandBack = 2;
/** Radians: looking up at the statue, down at the blocks, and down while bowing */
const LookAtStatue = -0.34;
const LookDown = 0.62;
const Bow = 0.55;
/** One bow: seconds down, and up again */
const BowDown = 0.9;
const BowUp = 0.6;
const TossSeconds = 1;
const ShakeSeconds = 1.6;
/** Moon blocks are drawn a little larger than they are, to be read on a phone */
const BlockScale = 1.6;

type Act = (seconds: number) => boolean;

export default function createWorship(
	context: ThreeContext, group: any, getModel: (name: string) => Promise<any>
): {update(deltaTime: number): void} {
	const {systemManager} = context;
	const {worship, floor, files} = TempleConfig;
	const controls = (): ControlsSystem => systemManager.getSystem(ControlsSystem);
	const buffers: Map<string, AudioBuffer> = new Map();
	let smoke: Smoke = null;
	let incense: Map<Deity, Smoke> = null;
	const burning: Map<Deity, number> = new Map();
	let blocks: any[] = null;
	let tube: any = null;
	let poems: string[][] = null;
	let at: {deity: Deity; x: number; z: number} = null;
	let act: Act = null;
	let actTime = 0;
	let time = 0;
	let pitch = LookAtStatue;
	let wasThirdPerson = false;
	let inHall = false;
	let asked = false;

	const load = async (): Promise<void> => {
		const names = Object.keys(worship.deities) as Deity[];
		const censer = TempleConfig.place.find(one => one.item === 'censer').at;

		smoke = createSmoke([[censer[0], censer[1] + files.censer.height - 0.1, censer[2]]], TemplePose.scale);
		incense = new Map(names.map(deity => {
			const cushion = TempleConfig.place.find(one => one.deity === deity).at;
			const table = TempleConfig.place.find(one => (
				one.item === 'altarTable' && one.at[1] === floor.y && Math.abs(one.at[0] - cushion[0]) < 2
			)).at;

			return [deity, createSmoke([-0.35, 0.35].map(x => [table[0] + x, table[1] + 1.45, table[2]]), TemplePose.scale)];
		}));

		for (const made of [smoke, ...incense.values()]) {
			await context.warmup.prepare(made.mesh);
			group.add(made.mesh);
			made.setStrength(0);
		}

		const block = await getModel('jiaoBlock');

		blocks = [block.clone(), block.clone()];
		tube = (await getModel('lotTube')).clone();

		for (const object of [...blocks, tube]) {
			object.scale.setScalar(object === tube ? 1 : BlockScale);
			object.visible = false;
			group.add(object);
		}

		const response = await fetch('./reserved/temple/fortunes.json');

		poems = (await response.json()).poems;
	};

	/** Sounds of the library; silent until the first tap, and nothing waits for them */
	const ring = (name: keyof typeof worship.sounds, after: number = 0): void => {
		const graph = controls().soundGraph;
		const {path, volume, rate} = worship.sounds[name];

		if (!graph) {
			return;
		}

		const play = (buffer: AudioBuffer): void => {
			const source = graph.context.createBufferSource();
			const gain = graph.context.createGain();

			source.buffer = buffer;
			source.playbackRate.value = rate;
			gain.gain.value = volume;
			source.connect(gain).connect(graph.out);
			source.start(graph.context.currentTime + after);
		};

		if (buffers.has(path)) {
			play(buffers.get(path));
			return;
		}

		ModelLibrary.loadRemote(path)
			.then(bytes => graph.context.decodeAudioData(bytes.slice(0)))
			.then(buffer => {
				buffers.set(path, buffer);
				play(buffer);
			})
			.catch(e => console.error(`No sound ${path}`, e));
	};

	const stopAct = (): void => {
		act = null;
		actTime = 0;
		controls().setCrouchToggled(false);
		tube.visible = false;
		panel.setBusy(false);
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

		stopAct();
		blocks.forEach(block => block.visible = false);
		panel.close();
		controls().setHeld(false);
		systemManager.getSystem(HandsSystem).isAway = false;
		hush(false);

		if (wasThirdPerson && !controls().isThirdPerson) {
			controls().toggleThirdPerson();
		}

		at = null;
	};

	const toss = (): Act => {
		const {result, flatUp} = throwJiao(Math.random);
		const thickness = files.jiaoBlock.size[1] * BlockScale;
		const cushion = files.cushion.size[1];
		const lands = blocks.map((block, i) => ({
			x: at.x + (i ? 0.22 : -0.22),
			z: at.z + (Math.random() - 0.5) * 0.15,
			// the flat side of the model is underneath
			y: floor.y + cushion + (flatUp[i] ? thickness : 0),
			flip: flatUp[i] ? Math.PI : 0,
			turn: (Math.random() - 0.5) * 0.9 + (i ? -0.3 : 0.3)
		}));
		let said = false;

		blocks.forEach(block => block.visible = true);
		pitch = LookDown;
		ring('jiao', TossSeconds);
		ring('jiao', TossSeconds + 0.12);

		return seconds => {
			const share = Math.min(1, seconds / TossSeconds);

			blocks.forEach((block, i) => {
				const land = lands[i];
				const from = {x: at.x + (i ? 0.1 : -0.1), y: floor.y + 1.2, z: at.z + StandBack - 0.45};

				block.position.set(
					from.x + (land.x - from.x) * share,
					from.y + (land.y - from.y) * share * share + Math.sin(share * Math.PI) * 0.45,
					from.z + (land.z - from.z) * share
				);
				block.rotation.set(land.flip + (1 - share) * Math.PI * (4 + i), land.turn, 0);
			});

			if (share === 1 && !said) {
				said = true;
				panel.say(JiaoWords[result]);
			}

			return seconds < TossSeconds + 0.3;
		};
	};

	const shake = (): Act => {
		const number = drawLot(Math.random, poems.length);

		tube.visible = true;
		pitch = 0.35;

		for (let i = 0; i < 6; i++) {
			ring('lot', 0.2 + i * 0.22);
		}

		return seconds => {
			const swing = Math.sin(seconds * 26) * 0.22 * Math.sin(Math.min(1, seconds / ShakeSeconds) * Math.PI);

			tube.position.set(at.x + swing * 0.3, floor.y + 1.05, at.z + StandBack - 0.9);
			tube.rotation.z = swing;

			if (seconds < ShakeSeconds) {
				return true;
			}

			tube.visible = false;
			panel.showPoem(number, poems[number - 1]);
			return false;
		};
	};

	const bow = (): Act => (seconds => {
		const one = BowDown + BowUp;

		if (seconds >= one * 3) {
			controls().setCrouchToggled(false);
			pitch = LookAtStatue;
			panel.say('拜了三拜');
			return false;
		}

		const isDown = seconds % one < BowDown;

		controls().setCrouchToggled(isDown);
		pitch = isDown ? Bow : LookAtStatue;
		return true;
	});

	const choose = (choice: Choice): void => {
		if (choice === 'leave') {
			leave();
			return;
		}

		stopAct();
		panel.hidePoem();
		panel.say('');
		blocks.forEach(block => block.visible = false);
		pitch = LookAtStatue;

		if (choice === 'incense') {
			burning.set(at.deity, worship.incenseSeconds);
			ring('bell');
			panel.say('香插好了');
			return;
		}

		act = choice === 'kneel' ? bow() : choice === 'jiao' ? toss() : shake();
		panel.setBusy(true);
	};
	const panel = new WorshipPanel(choose);

	const enter = (near: typeof at): void => {
		at = near;
		wasThirdPerson = controls().isThirdPerson;

		if (wasThirdPerson) {
			controls().toggleThirdPerson();
		}

		controls().setHeld(true);
		systemManager.getSystem(HandsSystem).isAway = true;
		hush(true);
		pitch = LookAtStatue;
		offerInteraction('temple', null, {x: 0, z: 0, yaw: 0});

		if (document.pointerLockElement) {
			document.exitPointerLock();
		}

		panel.open(worship.deities[near.deity]);
	};

	return {
		update(deltaTime: number): void {
			const system = controls();
			const feet = system.feetHeight;

			time += deltaTime;

			const person = system.personPosition;
			const {x, z} = toTemple(person.x, person.z);
			const isAbout = feet !== null && Math.abs(feet / TemplePose.scale - TempleConfig.site.y - floor.y) < 2 && !system.isBusy && Math.abs(x) < floor.x1 && z > floor.z0 && z < floor.z1;

			if (isAbout && !asked) {
				asked = true;
				load().catch(e => console.error('Could not set up the worship', e));
			}

			if (!poems) {
				return;
			}

			// the burner smokes on its own, the sticks before one of the four for a while after they are set
			smoke.setStrength(0.6);
			smoke.update(time);

			for (const [deity, made] of incense) {
				const left = Math.max(0, (burning.get(deity) ?? 0) - deltaTime);

				burning.set(deity, left);
				made.setStrength(Math.min(1, left / 8));
				made.update(time);
			}

			if (isAbout && !inHall) {
				ring('bell');
			}

			inHall = isAbout;

			const yawOf = system.walkYaw;
			const me = {x: person.x, z: person.z, yaw: yawOf};

			if (!at) {
				const near = isAbout ? getNearDeity(x, z) : null;

				offerInteraction('temple', near && {
					...fromTemple(near.x, near.z - 4),
					label: `參拜${worship.deities[near.deity]}`,
					run: () => enter(near)
				}, me);
				return;
			}

			// pushing the stick or a walking key is leaving, as is being somewhere else all at once
			if (!isAbout || system.isPushing || Math.hypot(x - at.x, z - at.z - StandBack) > 4) {
				leave();
				return;
			}

			const share = 1 - Math.exp(-6 * deltaTime);
			const stand = fromTemple(at.x, at.z + StandBack);

			system.nudgeTo(person.x + (stand.x - person.x) * share, person.z + (stand.z - person.z) * share);
			// straight ahead is to the north
			system.turnView(getTurn(yawOf, 0) * share, (pitch - system.walkPitch) * share);

			if (act) {
				actTime += deltaTime;

				if (!act(actTime)) {
					act = null;
					actTime = 0;
					panel.setBusy(false);
				}
			}
		}
	};
}
