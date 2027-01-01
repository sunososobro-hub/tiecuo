import SystemManager from "./SystemManager";
import System from "./System";
import ControlsSystem from "./systems/ControlsSystem";
import RideSystem from "./systems/RideSystem";
import UISystem from "./systems/UISystem";
import {SystemNames, SystemType} from "./systemList";
import gameHud from "./gameHud";
import Menu from "./menu/menuState";
import {updateEntering} from "./menu/entering";
import FrameMeter from "./FrameMeter";
import timing, {measure} from "./three/timing";
import {recordPlay} from "./playRecord";
import {takeShot} from "./screenshot";
import {gamePace, getRate, isPaced} from "./framePace";
import {smooth} from "./smoothRate";
import showSmoothNotice from "./smoothNotice";

/** Every frame of the page, from the home page on: how often one is drawn, whether the game stands still, and who has their turn */
export default class FrameLoop {
	private readonly loop = (time: number): void => this.update(time);
	private time: number = 0;
	private isHushed: boolean = false;
	/** Null until its code has come */
	public engineType: SystemType = null;

	public constructor(private readonly systemManager: SystemManager) {
	}

	public start(): void {
		this.update(0);
	}

	/** Undefined until it is there */
	public get engine(): System & {isBuilding?: boolean} {
		return this.systemManager.getSystem(this.engineType);
	}

	/**
	 * The home page opened in the middle of a game: the game stands still, and is silent (#560).
	 * The same while one is off looking at the real street (#577)
	 */
	private get isPaused(): boolean {
		return Menu.paused || gameHud.isPaused;
	}

	private hush(isPaused: boolean): void {
		if (!isPaused && !this.isHushed) {
			return;
		}

		// asked every frame: a tap on the home page may wake the sound again
		const context = this.systemManager.getSystem(ControlsSystem)?.soundContext;

		if (context && isPaused && context.state === 'running') {
			context.suspend();
		} else if (context && !isPaused) {
			context.resume();
		}

		this.isHushed = isPaused;
	}

	/** On a phone, how many frames a second are wanted just now (#843) */
	private get rate(): number | null {
		if (!isPaced) {
			return null;
		}

		return getRate({
			isPhone: true, isHome: Menu.open, isPaused: this.isPaused, isEntering: Menu.isEntering,
			// until the engine is there it is still loading
			isBuilding: this.engine?.isBuilding ?? true, isSmooth: smooth.isOn
		});
	}

	/** Sixty frames (#1006, #1026): back to thirty when the phone has not kept up for a while. Only the game itself counts, with its map there */
	private watchSmooth(): void {
		if (!smooth.isOn) {
			return;
		}

		const {engine} = this;
		const isBusy = !engine || engine.isBuilding || Menu.open || Menu.isEntering || this.isPaused;

		if (smooth.tick(gamePace.gap, isBusy)) {
			showSmoothNotice();
		}
	}

	private update(rafTime: number): void {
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

		const {isPaused} = this;
		this.hush(isPaused);

		if (!isPaused) {
			this.updateSystems(deltaTime);
		}

		if (!Menu.open && this.engine) {
			recordPlay(this.systemManager, seconds, deltaTime, isPaused);
		}

		if (!isPaused) {
			takeShot();
		}

		updateEntering(this.systemManager, this.engineType);

		FrameMeter.update(frameStart);
		this.systemManager.getSystem(UISystem).updateFrameTime(performance.now() - frameStart);
	}

	private updateSystems(deltaTime: number): void {
		this.systemManager.updateSystems(deltaTime, (type, update) => {
			// The engine counts its own parts
			if (type === this.engineType) {
				update();
			} else {
				measure(SystemNames.get(type) ?? '其他系統', update);
			}
		});
	}
}
