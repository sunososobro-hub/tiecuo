// first: everything after it asks how big the screen is
import {IslandName, isIslandShown} from "~/lib/scenery/island";
import {sayTurn} from "~/app/sideways";
import RenderSystem from "./systems/RenderSystem";
import TileSystem from "./systems/TileSystem";
import ControlsSystem from "./systems/ControlsSystem";
import PickingSystem from "./systems/PickingSystem";
import CursorStyleSystem from './systems/CursorStyleSystem';
import SystemManager from "./SystemManager";
import TileObjectsSystem from "./systems/TileObjectsSystem";
import PeopleSystem from "./systems/PeopleSystem";
import GuessSystem from "./systems/GuessSystem";
import StoreSystem from "./systems/StoreSystem";
import StreetSystem from "./systems/StreetSystem";
import DoorSystem from "./systems/DoorSystem";
import RideSystem from "./systems/RideSystem";
import PhoneHudSystem from "./systems/PhoneHudSystem";
import FurnitureSystem from "./systems/FurnitureSystem";
import HandsSystem from "./systems/HandsSystem";
import TileLoadingSystem from "./systems/TileLoadingSystem";
import MapWorkerSystem from "./systems/MapWorkerSystem";
import MapTimeSystem from "./systems/MapTimeSystem";
import UISystem from "./systems/UISystem";
import SceneSystem from './systems/SceneSystem';
import ResourceLoader, {ResourceJSON} from './world/ResourceLoader';
import ModelLibrary from './world/ModelLibrary';
import resourcesList from '../resources/resources.json';
import VehicleSystem from "./systems/VehicleSystem";
import TerrainSystem from "./systems/TerrainSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import SlippyMapSystem from "~/app/systems/SlippyMapSystem";
import System from "~/app/System";
import gameHud from "~/app/gameHud";
import Menu from "~/app/menu/menuState";
import {loadPeopleFiles} from "~/app/world/people/PeopleLoader";
import FrameMeter from "~/app/FrameMeter";
import {describeGame} from "~/app/perfStates";
import timing, {measure} from "~/app/three/timing";
import {giveUp, isThreeEngine, stopDrawing} from "~/app/three/engineChoice";
import startRecord, {AskAfter} from "~/app/startRecord";
import lossRecord from "~/app/lossRecord";
import {takeShot} from "~/app/screenshot";
import {showLightNotice, showStop} from "~/app/startNotice";
import {expectNoHome, frame, part, setMode, step, watchPlaying} from "~/app/playStats";
import session from "~/app/duel/session";
import {updateEntering} from "./menu/entering";
import {gamePace, getRate, isPaced} from "./framePace";
import {smooth} from "./smoothRate";
import showSmoothNotice from "./smoothNotice";

/** What each system is called in the record (#617): 模擬 alone did not say where a long frame came from */
// a phone held upright is told to lie on its side; the menu takes it away where it is seen upright
sayTurn();

const SystemNames: [new () => System, string][] = [
	[RenderSystem, '畫圖'],
	[ControlsSystem, '走路和鏡頭'],
	[PeopleSystem, '人和殭屍'],
	[TileSystem, '圖磚清單'],
	[TileObjectsSystem, '圖磚物件'],
	[SceneSystem, '場景'],
	[StreetSystem, '街上物件'],
	[StoreSystem, '店'],
	[FurnitureSystem, '家具'],
	[DoorSystem, '門'],
	[RideSystem, '車'],
	[TerrainSystem, '地形'],
	[TileLoadingSystem, '載圖磚'],
	[MapWorkerSystem, '圖磚工人'],
	[MapTimeSystem, '時間'],
	[HandsSystem, '手'],
	[UISystem, '介面'],
	[PhoneHudSystem, '手機按鈕'],
	[SlippyMapSystem, '平面地圖'],
	[PickingSystem, '點選'],
	[GuessSystem, '猜地點']
];
const systemNames = new Map(SystemNames);

class App {
	private loop = (deltaTime: number): void => this.update(deltaTime);
	private time = 0;
	private systemManager: SystemManager;
	private renderSystem: {new(): System} = RenderSystem;

	public constructor() {
		if (!Menu.open) {
			expectNoHome();
		}

		// the tab too: whoever comes by a link to the island came for the island (#1031)
		if (isIslandShown()) {
			document.title = IslandName;
		}

		// The light picture did not help either: no more trying without being asked
		if (startRecord.fails >= AskAfter) {
			showStop('連續幾次都沒能進到遊戲。先關掉其他分頁，再試一次。', '再試一次', () => this.init(), 'repeat');
		} else {
			this.init();
		}
	}

	private init(): void {
		if (startRecord.isLight) {
			showLightNotice();
		}

		this.systemManager = new SystemManager();
		describeGame(this.systemManager, () => this.systemManager.getSystem(this.renderSystem));

		this.systemManager.addSystems(SettingsSystem);
		this.systemManager.addSystems(UISystem);

		if (isPaced) {
			this.systemManager.getSystem(SettingsSystem).settings.onChange('smooth', ({statusValue}) => smooth.want(statusValue === 'auto'), true);
		}

		ResourceLoader.addFromJSON(resourcesList as ResourceJSON);
		ModelLibrary.connect();
		// 「按下開局」 and the minutes played (#839)
		Menu.listen(() => {
			if (Menu.started) {
				step('press');
			}
		});
		watchPlaying(() => Menu.started && !Menu.open && !gameHud.isPaused);
		// behind the home page everything is fetched, the people too
		if (Menu.open) {
			loadPeopleFiles((share: number) => Menu.report('people', share))
				.then(() => part('models'))
				.catch(e => {
					console.warn('No people: the model library is not available', e);
					Menu.report('people', 1);
				});
		}
		Promise.all([
			ResourceLoader.loadEssentials((progress: number) => {
				this.systemManager.getSystem(UISystem).setResourcesLoadingProgress(progress);
				Menu.report('textures', progress);
			}).then(() => part('textures')),
			this.loadEngine().then(() => {
				part('engine');
				Menu.report('engine', 1);
			})
		]).then(() => {
			this.systemManager.addSystems(
				ControlsSystem,
				MapTimeSystem,
				TerrainSystem,
				TileSystem,
				SceneSystem,
				CursorStyleSystem,
				PickingSystem,
				TileObjectsSystem,
				PeopleSystem,
				StoreSystem,
				StreetSystem,
				FurnitureSystem,
				DoorSystem,
				RideSystem,
				PhoneHudSystem,
				HandsSystem,
				SlippyMapSystem,
				GuessSystem,
				VehicleSystem,
				this.renderSystem,
				MapWorkerSystem,
				TileLoadingSystem,
			);

			startRecord.reach('準備地圖', isThreeEngine(location.search) ? '' : '舊引擎');
			ResourceLoader.loadRemaining();

			if (!isThreeEngine(location.search)) {
				document.getElementById('canvas').addEventListener('webglcontextlost', () => stopDrawing('WebGL'));
			}
		}).catch(giveUp);

		this.update();
	}

	/** `?engine=old` does not download the new engine */
	private async loadEngine(): Promise<void> {
		if (!isThreeEngine(location.search)) {
			return;
		}

		try {
			this.renderSystem = (await import('./three/ThreeRenderSystem')).default;
		} catch (error) {
			giveUp(error);
		}
	}

	private hushed: boolean = false;

	private hush(paused: boolean): void {
		if (!paused && !this.hushed) {
			return;
		}

		// asked every frame: a tap on the home page may wake the sound again
		const context = this.systemManager.getSystem(ControlsSystem)?.soundContext;

		if (context && paused && context.state === 'running') {
			context.suspend();
		} else if (context && !paused) {
			context.resume();
		}

		this.hushed = paused;
	}

	/** On a phone, how many frames a second are wanted just now (#843) */
	private get rate(): number | null {
		if (!isPaced) {
			return null;
		}

		// only the new engine tells; until it does, it is still loading
		const engine = this.systemManager.getSystem(this.renderSystem) as System & {isBuilding?: boolean};

		return getRate({
			isPhone: true, isHome: Menu.open, isPaused: Menu.paused || gameHud.isPaused, isEntering: Menu.isEntering, isBuilding: engine?.isBuilding ?? true,
			isSmooth: smooth.isOn
		});
	}

	/** Sixty frames (#1006, #1026): back to thirty when the phone has not kept up for a while. Only the game itself counts, with its map there */
	private watchSmooth(): void {
		if (!smooth.isOn) {
			return;
		}

		const engine = this.systemManager.getSystem(this.renderSystem) as System & {isBuilding?: boolean};
		const isBusy = !engine || engine.isBuilding || Menu.open || Menu.isEntering || Menu.paused || gameHud.isPaused;

		if (smooth.tick(gamePace.gap, isBusy)) {
			showSmoothNotice();
		}
	}

	private update(rafTime = 0): void {
		requestAnimationFrame(this.loop);

		smooth.see(rafTime);

		// Left out: the time stays where it was, and the next frame gets all of it
		if (!gamePace.take(rafTime, this.rate)) {
			return;
		}

		this.watchSmooth();
		gamePace.beat = smooth.beat;

		const frameStart = performance.now();
		// a crash slows the time for a moment (#529)
		const seconds = (rafTime - this.time) / 1e3;
		const deltaTime = seconds * (this.systemManager.getSystem(RideSystem)?.pace.step(seconds) ?? 1);
		this.time = rafTime;

		// the home page is not the game
		timing.frame(Menu.open ? null : rafTime);

		// The new engine counts its own parts
		// the home page opened in the middle of a game: the game stands still, and is silent (#560)
		// the same while one is off looking at the real street (#577)
		const isPaused = Menu.paused || gameHud.isPaused;
		this.hush(isPaused);

		if (!isPaused) this.systemManager.updateSystems(deltaTime, (type, update) => {
			if (type === this.renderSystem && type !== RenderSystem) {
				update();
			} else {
				measure(systemNames.get(type) ?? '其他系統', update);
			}
		});

		if (!Menu.open && this.systemManager.getSystem(this.renderSystem)) {
			startRecord.reach('遊戲中');
			startRecord.play(deltaTime);

			if (this.systemManager.getSystem(ControlsSystem)?.walkState === 'walking' && !Menu.isEntering) {
				if (Menu.mode === 'infect' || Menu.mode === 'zombie') {
					setMode(session.round ? 'duel' : Menu.mode === 'infect' ? 'infect' : 'survival');
				}

				step('in');

				// the real time between two frames, not the slowed one of a crash
				if (!isPaused) {
					frame(seconds);
				}
			}
			lossRecord.play(startRecord.seconds);
		}

		if (!isPaused) {
			takeShot();
		}

		updateEntering(this.systemManager, this.renderSystem);

		FrameMeter.update(frameStart);

		const frameTime = performance.now() - frameStart;
		this.systemManager.getSystem(UISystem).updateFrameTime(frameTime);
	}
}

export default new App;
