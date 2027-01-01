import * as THREE from 'three/webgpu';
import ModelLibrary from "~/app/world/ModelLibrary";
import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem from "~/app/systems/HandsSystem";
import offerInteraction from "~/app/world/story/Interact";
import WorshipPanel, {Choice} from "~/app/world/temple/WorshipPanel";
import createSmoke, {Smoke} from "~/app/three/templeSmoke";
import type {ThreeContext} from "~/app/three/parts";
import {getTemplePlaces, getTempleStep, isInBox, TempleConfig, TemplePlace, TempleScale} from "~/lib/scenery/temple";
import {Deity, drawLot, getNearDeity, getTurn, JiaoWords, throwJiao} from "~/lib/scenery/worship";

// Worshipping at the temple of the island (#1033): incense, bowing, moon blocks and lots, before any of the four

/** Radians: looking down while bowing */
const Bow = 0.55;
/** One bow: seconds down, and up again */
const BowDown = 0.9;
const BowUp = 0.6;
const TossSeconds = 1;
const ShakeSeconds = 1.6;
type Act = (seconds: number) => boolean;

/** What the temple can make of its own models */
export interface WorshipModels {
	makeGroup(places: TemplePlace[]): Promise<any>;
	/** One loose piece of a model, standing on its origin */
	makePiece(name: string): Promise<any>;
}

export default function createWorship(
	context: ThreeContext, group: any, center: {x: number; z: number}, models: WorshipModels
): {update(deltaTime: number): void} {
	const {systemManager} = context;
	const {worship, files, hall, yard} = TempleConfig;
	const {standBack, lookAtStatue, lookDown, blockScale} = worship;
	const controls = (): ControlsSystem => systemManager.getSystem(ControlsSystem);
	const buffers: Map<string, AudioBuffer> = new Map();
	let smoke: Smoke = null;
	let incense: Map<Deity, Smoke> = null;
	const sticks: Map<Deity, any> = new Map();
	const burning: Map<Deity, number> = new Map();
	let blocks: any[] = null;
	let tube: any = null;
	let poems: string[][] = null;
	let at: {deity: Deity; x: number; z: number} = null;
	let act: Act = null;
	let actTime = 0;
	let time = 0;
	let pitch = lookAtStatue;
	let wasThirdPerson = false;
	let inHall = false;
	let asked = false;

	const load = async (): Promise<void> => {
		const names = Object.keys(worship.deities) as Deity[];
		const places = getTemplePlaces();
		const censer = places.find(one => one.item === 'censer').at;

		smoke = createSmoke([[censer[0], censer[1] + files.censer.height - 0.1, censer[2]]], TempleScale);
		incense = new Map();

		for (const deity of names) {
			const own = places.filter(one => one.item === 'incenseStick' && one.deity === deity);

			incense.set(deity, createSmoke(own.map(({at, scale}) => (
				[at[0], at[1] + files.incenseStick.size[1] * (scale as number), at[2]]
			)), TempleScale));

			const made = await models.makeGroup(own);

			await context.warmup.prepare(made);
			made.visible = false;
			group.add(made);
			sticks.set(deity, made);
		}

		for (const made of [smoke, ...incense.values()]) {
			await context.warmup.prepare(made.mesh);
			group.add(made.mesh);
			made.setStrength(0);
		}

		const block = await models.makePiece('moonBlocks');
		const cup = places.find(one => one.item === 'stickCup');

		blocks = [block, block.clone()];
		tube = await models.makeGroup([{item: 'stickCup', at: [0, 0, 0]}]);

		for (const object of [...blocks, tube]) {
			object.scale.setScalar(object === tube ? cup.scale as number : blockScale);
			object.visible = false;
			await context.warmup.prepare(object);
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

	const leave = (): void => {
		if (!at) {
			return;
		}

		stopAct();
		blocks.forEach(block => block.visible = false);
		panel.close();
		controls().setHeld(false);
		systemManager.getSystem(HandsSystem).isAway = false;

		if (wasThirdPerson && !controls().isThirdPerson) {
			controls().toggleThirdPerson();
		}

		at = null;
	};

	const toss = (): Act => {
		const {result, flatUp} = throwJiao(Math.random);
		const floor = getTempleStep(at.x, at.z);
		const thickness = files.moonBlocks.size[1] * blockScale;
		const cushion = files.kneelingCushion.size[1];
		const lands = blocks.map((block, i) => ({
			x: at.x + (i ? 0.22 : -0.22),
			z: at.z + (Math.random() - 0.5) * 0.15,
			// the flat side of the model is underneath
			y: floor + cushion + (flatUp[i] ? thickness : 0),
			flip: flatUp[i] ? Math.PI : 0,
			turn: (Math.random() - 0.5) * 0.9 + (i ? -0.3 : 0.3)
		}));
		let said = false;

		blocks.forEach(block => block.visible = true);
		pitch = lookDown;
		ring('jiao', TossSeconds);
		ring('jiao', TossSeconds + 0.12);

		return seconds => {
			const share = Math.min(1, seconds / TossSeconds);

			blocks.forEach((block, i) => {
				const land = lands[i];
				const from = {x: at.x + (i ? 0.1 : -0.1), y: floor + 1.2, z: at.z + standBack - 0.4};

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
		const floor = getTempleStep(at.x, at.z);

		tube.visible = true;
		pitch = 0.35;

		for (let i = 0; i < 6; i++) {
			ring('lot', 0.2 + i * 0.22);
		}

		return seconds => {
			const swing = Math.sin(seconds * 26) * 0.22 * Math.sin(Math.min(1, seconds / ShakeSeconds) * Math.PI);

			tube.position.set(at.x + swing * 0.3, floor + 1.05, at.z + standBack - 0.8);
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
			pitch = lookAtStatue;
			panel.say('拜了三拜');
			return false;
		}

		const isDown = seconds % one < BowDown;

		controls().setCrouchToggled(isDown);
		pitch = isDown ? Bow : lookAtStatue;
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
		pitch = lookAtStatue;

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
		pitch = lookAtStatue;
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
			const x = (person.x - center.x) / TempleScale;
			const z = (person.z - center.z) / TempleScale;
			const isAbout = feet !== null && !system.isBusy && isInBox(yard, x, z);
			const isInHall = isAbout && isInBox(hall, x, z);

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
				sticks.get(deity).visible = left > 0;
				made.setStrength(Math.min(1, left / 8));
				made.update(time);
			}

			if (isInHall && !inHall) {
				ring('bell');
			}

			inHall = isInHall;

			const yawOf = system.walkYaw;
			const me = {x: person.x, z: person.z, yaw: yawOf};

			if (!at) {
				const near = isInHall ? getNearDeity(x, z) : null;

				offerInteraction('temple', near && {
					x: center.x + near.x * TempleScale, z: center.z + (near.z - 1.9) * TempleScale,
					label: `參拜${worship.deities[near.deity]}`,
					run: () => enter(near)
				}, me);
				return;
			}

			// pushing the stick or a walking key is leaving, as is being somewhere else all at once
			if (!isInHall || system.isPushing || Math.hypot(x - at.x, z - at.z - standBack) > 2.5) {
				leave();
				return;
			}

			const share = 1 - Math.exp(-6 * deltaTime);
			const stand = {x: center.x + at.x * TempleScale, z: center.z + (at.z + standBack) * TempleScale};

			system.nudgeTo(person.x + (stand.x - person.x) * share, person.z + (stand.z - person.z) * share);
			// straight ahead is -z of the temple, and of the map
			system.turnView(getTurn(yawOf, -Math.PI / 2) * share, (pitch - system.walkPitch) * share);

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
