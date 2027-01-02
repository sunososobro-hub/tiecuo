import SystemManager from "~/app/SystemManager";
import {getEnterSeconds} from "./menu/entering";
import System from "~/app/System";
import ControlsSystem from "~/app/systems/ControlsSystem";
import HandsSystem from "~/app/systems/HandsSystem";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import PeopleSystem from "~/app/systems/PeopleSystem";
import RideSystem from "~/app/systems/RideSystem";
import FrameMeter from "~/app/FrameMeter";
import timing, {describeTiming} from "~/app/three/timing";
import lossRecord from "~/app/lossRecord";
import startRecord from "~/app/startRecord";
import {getCard} from "~/lib/perf/perfRecord";
import {describeAgent} from "~/lib/report/reportFields";
import Menu from "~/app/menu/menuState";
import type {GameMode} from "~/lib/game/mode";
import {isGun} from "~/lib/game/fight";
import {zombieLoad} from "~/lib/game/zombieLoad";

/** Seconds after a shot that still count as shooting: what it stirs up goes on for a while */
const ShootingTime = 2;

const ModeNames: Record<GameMode, string> = {zombie: '打殭屍', infect: '當殭屍', race: '跑山計分', relax: '放鬆', guess: '猜地點', freeway: '國道'};

/** What the engine tells; nothing until it is there */
interface Engine extends System {
	note?: string;
	isBuilding?: boolean;
	quality?: {label: string; level: {name: string}};
}

/** What the record (lib/perf) is told of this game (#603): no places, nothing about who plays */
export function describeGame(systems: SystemManager, getEngine: () => System): void {
	let shots = 0;
	let shotAt = -Infinity;

	const getAction = (): string => {
		const controls = systems.getSystem(ControlsSystem);
		const hands = systems.getSystem(HandsSystem);
		const now = performance.now();

		if (hands && hands.shots !== shots) {
			shots = hands.shots;
			shotAt = isGun(systems.getSystem(PeopleSystem).held) ? now : shotAt;
		}

		if (controls?.walkState !== 'walking') {
			return '看地圖';
		}

		if (controls.ride) {
			return systems.getSystem(RideSystem)?.driven?.spec.lean > 0 ? '騎車' : '開車';
		}

		return now - shotAt < ShootingTime * 1000 ? '開槍' : '走路';
	};

	// asked while it still draws: a card that has been taken away does not say its name
	let card = '';

	describeTiming(() => [
		(card ||= timing.renderer ? getCard(timing.renderer) : '', getAction()),
		// it points down from the sun
		systems.getSystem(MapTimeSystem)?.sunDirection?.y > 0 ? '晚上' : '白天',
		(getEngine() as Engine)?.isBuilding ? '補地圖中' : '地圖補完',
		zombieLoad(systems.getSystem(PeopleSystem)?.activeZombieCount ?? null)
	], () => {
		const engine = getEngine() as Engine;

		return [
			`引擎：${engine?.note ?? '還沒好'}${engine?.quality ? `｜畫質：${engine.quality.label}` : ''}`,
			`版本：${BUILD_DATE} · ${COMMIT_SHA.slice(0, 7)}`,
			...(getEnterSeconds() === null ? [] : [`進場秒數：${getEnterSeconds().toFixed(1)}`])
		];
	});

	const getQuality = (): string => {
		const name = (getEngine() as Engine)?.quality?.level.name;

		return name ? `畫質${name}` : '';
	};

	FrameMeter.describe(getQuality);
	lossRecord.describe(() => [ModeNames[Menu.mode], getAction(), getQuality()].filter(Boolean), () => timing.text(), () => {
		const {frames, fps, longest, hitches, longHitches} = timing.stats();

		return {
			version: `${BUILD_DATE} · ${COMMIT_SHA.slice(0, 7)}`,
			mode: ModeNames[Menu.mode],
			quality: (getEngine() as Engine)?.quality?.label,
			...(frames ? {fps, longestMs: longest, hitches, longHitches} : {}),
			gpu: card || undefined,
			errors: [startRecord.note],
			...describeAgent(navigator.userAgent)
		};
	});
}
