import RenderSystem from "./systems/RenderSystem";
import TileSystem from "./systems/TileSystem";
import ControlsSystem from "./systems/ControlsSystem";
import PickingSystem from "./systems/PickingSystem";
import CursorStyleSystem from './systems/CursorStyleSystem';
import SystemManager from "./SystemManager";
import TileObjectsSystem from "./systems/TileObjectsSystem";
import PeopleSystem from "./systems/PeopleSystem";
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
import Menu from "~/app/menu/menuState";
import {loadPeopleFiles} from "~/app/world/people/PeopleLoader";
import sideways from "~/app/sideways/sideways";
import FrameMeter from "~/app/FrameMeter";
import {describeGame} from "~/app/perfStates";
import timing, {measure} from "~/app/three/timing";
import {giveUp, isThreeEngine, stopDrawing} from "~/app/three/engineChoice";
import startRecord, {AskAfter} from "~/app/startRecord";
import {showLastStart, showLightNotice, showStop} from "~/app/startNotice";
import {isDebugMode} from "~/app/debug";

/** What the player and the others do; the rest only loads */
const StandingStill: Set<unknown> = new Set([
	ControlsSystem, PeopleSystem, StreetSystem, DoorSystem, RideSystem, HandsSystem, VehicleSystem
]);

class App {
	private loop = (deltaTime: number): void => this.update(deltaTime);
	private time = 0;
	private wasPaused = false;
	private systemManager: SystemManager;
	private renderSystem: {new(): System} = RenderSystem;

	public constructor() {
		if (isDebugMode) {
			showLastStart();
		}

		// The light picture did not help either: no more trying without being asked
		if (startRecord.fails >= AskAfter) {
			showStop('連續幾次都沒能進到遊戲。先關掉其他分頁，再試一次。', '再試一次', () => this.init());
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

		ResourceLoader.addFromJSON(resourcesList as ResourceJSON);
		ModelLibrary.connect();
		// behind the home page everything is fetched, the people too
		if (Menu.open) {
			loadPeopleFiles((share: number) => Menu.report('people', share))
				.catch(e => {
					console.warn('No people: the model library is not available', e);
					Menu.report('people', 1);
				});
		}
		Promise.all([
			ResourceLoader.loadEssentials((progress: number) => {
				this.systemManager.getSystem(UISystem).setResourcesLoadingProgress(progress);
				Menu.report('textures', progress);
			}),
			this.loadEngine().then(() => Menu.report('engine', 1))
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

	/**
	 * The phone has to be turned (#574): nobody moves and nothing is drawn or heard, what is on its way goes on loading.
	 * Before one stands on the ground there is nothing to stop
	 */
	private get isPaused(): boolean {
		const controls = this.systemManager.getSystem(ControlsSystem);

		return sideways.isPaused && controls?.walkState === 'walking';
	}

	private quieten(isPaused: boolean): void {
		if (!isPaused && !this.wasPaused) {
			return;
		}

		this.wasPaused = isPaused;
		const context = this.systemManager.getSystem(ControlsSystem).soundGraph?.context;

		// asked every frame: a tap on the page wakes the sounds
		if (isPaused && context?.state === 'running') {
			context.suspend();
		} else if (!isPaused && context?.state === 'suspended') {
			context.resume();
		}
	}

	private update(rafTime = 0): void {
		requestAnimationFrame(this.loop);

		const frameStart = performance.now();
		// a crash slows the time for a moment (#529)
		const seconds = (rafTime - this.time) / 1e3;
		const deltaTime = seconds * (this.systemManager.getSystem(RideSystem)?.pace.step(seconds) ?? 1);
		this.time = rafTime;

		const isPaused = this.isPaused;
		// neither the home page nor a phone to be turned is the game
		timing.frame(isPaused || Menu.open ? null : rafTime);
		this.quieten(isPaused);

		// The new engine counts its own parts
		this.systemManager.updateSystems(deltaTime, (type, update) => {
			if (isPaused && (type === this.renderSystem || StandingStill.has(type))) {
				return;
			}

			if (type === this.renderSystem && type !== RenderSystem) {
				update();
			} else {
				measure(type === RenderSystem ? '畫圖' : '模擬', update);
			}
		});

<<<<<<< HEAD
		FrameMeter.update(frameStart);
=======
		if (!Menu.open && this.systemManager.getSystem(this.renderSystem)) {
			startRecord.reach('遊戲中');
			startRecord.play(deltaTime);
		}

		this.frameMeter?.update(frameStart);
>>>>>>> origin/main

		const frameTime = performance.now() - frameStart;
		this.systemManager.getSystem(UISystem).updateFrameTime(frameTime);
	}
}

export default new App;
