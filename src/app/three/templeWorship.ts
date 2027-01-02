import ControlsSystem from "~/app/systems/ControlsSystem";
import offerInteraction from "~/app/world/story/Interact";
import createSmoke, {Smoke} from "~/app/three/templeSmoke";
import getRite, {engaged, RitePlace} from "~/app/three/rite";
import type {ThreeContext} from "~/app/three/parts";
import {IslandRise} from "~/lib/scenery/island";
import {fromTemple, TempleConfig, TemplePose, toTemple} from "~/lib/scenery/temple";
import {Deity, getNearDeity} from "~/lib/scenery/worship";

// Worshipping at the great hall of the island (#1033): before any of the four, with incense that burns for a while. What is done is
// in rite.ts, which the small temples have too

/** Meters in front of the cushion's middle where one stands */
const StandBack = 2;
/** Radians: looking up at the statue */
const LookAtStatue = -0.34;

export default function createWorship(context: ThreeContext, group: any): {update(deltaTime: number): void} {
	const {systemManager} = context;
	const {worship, floor, files} = TempleConfig;
	const rite = getRite(context);
	const controls = (): ControlsSystem => systemManager.getSystem(ControlsSystem);
	const burning: Map<Deity, number> = new Map();
	let smoke: Smoke = null;
	let incense: Map<Deity, Smoke> = null;
	let place: RitePlace = null;
	let time = 0;
	let inHall = false;
	let asked = false;
	let isReady = false;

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

		await rite.prepare();
		isReady = true;
	};

	const enter = ({deity, x, z}: {deity: Deity; x: number; z: number}): void => {
		offerInteraction('temple', null, {x: 0, z: 0, yaw: 0});
		place = {
			name: worship.deities[deity],
			...fromTemple(x, z + StandBack), y: TemplePose.y + floor.y * IslandRise, yaw: 0, pitch: LookAtStatue,
			ahead: StandBack, cushion: files.cushion.size[1], lot: 'guanyin',
			choices: [['incense', '上香'], ['kneel', '跪拜'], ['jiao', '擲筊'], ['lot', '抽籤']],
			run(): null {
				burning.set(deity, worship.incenseSeconds);
				rite.sound('bell');
				rite.panel.say('香插好了');
				return null;
			}
		};
		rite.enter(place);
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

			if (!isReady) {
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
				rite.sound('bell');
			}

			inHall = isAbout;

			const near = isAbout && !engaged.by ? getNearDeity(x, z) : null;

			offerInteraction('temple', near && {
				...fromTemple(near.x, near.z - 4),
				label: `參拜${worship.deities[near.deity]}`,
				run: () => enter(near)
			}, {x: person.x, z: person.z, yaw: system.walkYaw});
		}
	};
}
