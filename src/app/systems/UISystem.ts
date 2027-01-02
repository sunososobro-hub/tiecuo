import Config from "~/app/Config";
import {isDebugAddress, skyStart} from "~/lib/game/debug";
import {isIslandShown} from "~/lib/scenery/island";
import {getSceneryTime, ScenerySky} from "~/lib/scenery/start";
import System from "../System";
import MathUtils from "~/lib/math/MathUtils";
import UI from "../ui/UI";
import ControlsSystem from "./ControlsSystem";
import PeopleSystem from "./PeopleSystem";
import {getAtoms} from "~/app/ui/state/atoms";
import MapTimeSystem from "~/app/systems/MapTimeSystem";
import PickingSystem from "~/app/systems/PickingSystem";
import SettingsSystem from "~/app/systems/SettingsSystem";
import SettingsStorageDecorator from "~/app/settings/SettingsStorageDecorator";
import TileLoadingSystem, {OverpassEndpoint} from "~/app/systems/TileLoadingSystem";
import UISystemState from "~/app/ui/UISystemState";
import UIActions from "~/app/ui/UIActions";
import {pickMode} from "~/app/three/pickMode";

const FPSUpdateInterval = 0.4;
// Not 'mapTimeMode': under that name every visit so far has stored the fixed morning, asked for or not
const TimeModeKey = 'skyMode';

export default class UISystem extends System {
	private ui: UI;
	// the scenery mode opens at the hour it looks its best, and stays there (#1236); the test game keeps its own
	private readonly isScenery: boolean = isIslandShown() && !isDebugAddress(location.search);
	private readonly sky = this.isScenery ?
		{mode: 0, time: ScenerySky.time, multiplier: 0} : skyStart(location.search, Date.now());
	private state: UISystemState = {
		activeFeature: null,
		fps: 0,
		fpsSmooth: 0,
		frameTime: 0,
		frameTimeSmooth: 0,
		mapTime: this.sky.time,
		mapTimeMode: this.getMapTimeMode(),
		mapTimeMultiplier: this.sky.multiplier,
		resourcesLoadingProgress: 0,
		resourceInProgressPath: '',
		isFlying: true,
		walkState: 'off',
		flightSpeed: Config.FlightDefaultSpeed,
		settingsSchema: {},
		overpassEndpoints: [],
		dataTimestamp: null
	};
	private fpsUpdateTimer = 0;

	public postInit(): void {
		this.ui = new UI(this.state);
		this.updateDOM();

		this.systemManager.onSystemReady(MapTimeSystem, system => {
			this.ui.addStateFieldListener('mapTimeMode', value => {
				system.setState(value);

				// the test game and the scenery leave the choice of the real one alone
				if (!isDebugAddress(location.search) && !this.isScenery) {
					localStorage.setItem(TimeModeKey, value.toString());
				}
			});
		});

		if (this.isScenery) {
			this.systemManager.getSystem(SettingsSystem).settings.onChange('sceneryHour', ({statusValue}) => {
				this.ui.setStateFieldValue('mapTime', getSceneryTime(statusValue));
			}, true);
		}

		this.systemManager.onSystemReady(PickingSystem, system => {
			this.ui.addStateFieldListener('activeFeature', value => {
				if (!value) {
					system.clearSelection();
				}
			});
		});

		this.systemManager.onSystemReady(TileLoadingSystem, system => {
			this.ui.addStateFieldListener('overpassEndpoints', value => {
				if (value.length > 0) {
					system.setOverpassEndpoints(value);
				}
			});

			system.fetchTilesTimestamp().then(timestamp => {
				this.ui.setStateFieldValue('dataTimestamp', timestamp);
			});
		});

		this.state.settingsSchema = this.systemManager.getSystem(SettingsSystem).schema;
	}

	private updateDOM(): void {
		const settingsSystem = this.systemManager.getSystem(SettingsSystem);
		const commonStorage = this.ui;
		const settingsStorage = new SettingsStorageDecorator(settingsSystem.settings);

		const atoms = getAtoms(commonStorage, settingsStorage);

		const actions: UIActions = {
			goToLatLon: (lat: number, lon: number): Promise<string | null> =>
				this.systemManager.getSystem(ControlsSystem).goToLatLon(lat, lon),
			goToState: (lat: number, lon: number, pitch: number, yaw: number, distance: number): void => {
				this.systemManager.getSystem(ControlsSystem).setState(lat, lon, pitch, yaw, distance);
			},
			walkToLatLon: (lat: number, lon: number): void => {
				this.systemManager.getSystem(ControlsSystem).walkToLatLon(lat, lon);
			},
			lookAtNorth: () => {
				this.systemManager.getSystem(ControlsSystem).lookAtNorth();
			},
			toggleFlight: () => {
				this.systemManager.getSystem(ControlsSystem).toggleFlight();
			},
			toggleWalk: () => {
				this.systemManager.getSystem(ControlsSystem).toggleWalk();
			},
			setFlightSpeed: (speed: number) => {
				this.systemManager.getSystem(ControlsSystem).setFlightSpeed(speed);
			},
			toggleThirdPerson: () => {
				this.systemManager.getSystem(ControlsSystem).toggleThirdPerson();
			},
			setCrouchToggled: (value: boolean) => {
				this.systemManager.getSystem(ControlsSystem).setCrouchToggled(value);
			},
			setFlightVerticalInput: (value: number) => {
				this.systemManager.getSystem(ControlsSystem).setFlightVerticalInput(value);
			},
			setTime: (time: number) => {
				this.ui.setStateFieldValue('mapTime', time);
			},
			resetSettings: () => settingsSystem.resetSettings(),
			setOverpassEndpoints: (endpoints: OverpassEndpoint[]) => {
				this.ui.setStateFieldValue('overpassEndpoints', endpoints);
			},
			resetOverpassEndpoints: () => {
				this.systemManager.getSystem(TileLoadingSystem).resetOverpassEndpoints();
			},
			getControlsStateHash: (): string => {
				return this.systemManager.getSystem(ControlsSystem).getCurrentStateHash();
			},
			getDebugTools: () => this.systemManager.getSystem(PeopleSystem)?.debugTools ?? null,
			pickGround: (clientX: number, clientY: number) =>
				pickMode.renderer?.pickGround(clientX, clientY) ?? null,
			clearGroundPick: () => pickMode.renderer?.clearGroundPick(),
			setGroundPicking: (isOn: boolean) => pickMode.isOn = isOn && pickMode.renderer !== null,
			isGroundPicking: () => pickMode.isOn,
			getViewpoint: () => {
				const controls = this.systemManager.getSystem(ControlsSystem);

				if (!controls || !controls.isTilesVisible) {
					return null;
				}

				// the person, not the camera some metres behind (#1401)
				const {x, z} = controls.personPosition;

				return {...MathUtils.meters2degrees(x, z), heading: MathUtils.toDeg(controls.northDirection)};
			},
			getStreetViewpoint: () => {
				const controls = this.systemManager.getSystem(ControlsSystem);

				return controls?.isTilesVisible ? controls.getStreetViewpoint() : null;
			},
			openPhoto: nameOf => {
				import('../photo/PhotoMode').then(({openPhoto}) => openPhoto(this.systemManager, nameOf))
					.catch(error => console.error('photo:', error));
			}
		}

		this.ui.update(atoms, actions);
	}

	public setResourcesLoadingProgress(progress: number): void {
		this.ui.setStateFieldValue('resourcesLoadingProgress', progress);
	}

	public setResourceInProgressPath(path: string): void {
		this.ui.setStateFieldValue('resourceInProgressPath', path);
	}

	public setActiveFeature(type: number, id: number): void {
		console.log(`feature ${type} ${id}`);

		this.ui.setStateFieldValue('activeFeature', {type, id});
	}

	public clearActiveFeature(): void {
		this.ui.setStateFieldValue('activeFeature', null);
	}

	public updateFrameTime(frameTime: number): void {
		const value = MathUtils.lerp(this.state.frameTime, frameTime, 0.1);
		this.ui.setStateFieldValue('frameTime', value);
	}

	public get mapTime(): number {
		return this.state.mapTime;
	}

	private getMapTimeMode(): number {
		const saved = isDebugAddress(location.search) || this.isScenery ? null : localStorage.getItem(TimeModeKey);

		return saved !== null ? parseInt(saved) : this.sky.mode;
	}

	private updateNorthDirection(): void {
		const controlsSystem = this.systemManager.getSystem(ControlsSystem);
		if (controlsSystem) {
			this.ui.setStateFieldValue('isFlying', controlsSystem.isFlying);
			this.ui.setStateFieldValue('walkState', controlsSystem.walkState);
			this.ui.setStateFieldValue('flightSpeed', Math.round(controlsSystem.flightSpeed));
		}
	}

	private updateOverpassEndpoints(): void {
		const tileLoadingSystem = this.systemManager.getSystem(TileLoadingSystem);
		if (tileLoadingSystem) {
			this.ui.setStateFieldValue('overpassEndpoints', tileLoadingSystem.overpassEndpoints);
		}
	}

	private updateMapTime(deltaTime: number): void {
		const newMapTime = this.state.mapTime + deltaTime * 1000 * this.state.mapTimeMultiplier;
		this.ui.setStateFieldValue('mapTime', newMapTime);
	}

	private updateFPS(deltaTime: number): void {
		const newFps = Math.min(Math.round(1 / deltaTime), 1e3);
		this.ui.setStateFieldValue('fps', MathUtils.lerp(this.state.fps, newFps, 0.1));

		if (this.fpsUpdateTimer >= FPSUpdateInterval) {
			this.fpsUpdateTimer = 0;
			this.ui.setStateFieldValue('fpsSmooth', this.state.fps);
			this.ui.setStateFieldValue('frameTimeSmooth', this.state.frameTime);
		}

		this.fpsUpdateTimer += deltaTime;
	}

	public update(deltaTime: number): void {
		this.updateFPS(deltaTime);
		this.updateMapTime(deltaTime);
		this.updateOverpassEndpoints();
		this.updateNorthDirection();
	}
}
