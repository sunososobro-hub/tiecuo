import {composePhoto, photoFile, PhotoLayer} from '../../../partmoor/selfie/photo.js';
import ControlsSystem from "~/app/systems/ControlsSystem";
import SceneSystem from "~/app/systems/SceneSystem";
import type SystemManager from "~/app/SystemManager";
import getWalkFov from "~/app/controls/walkFov";
import type {Aim, Lens, View} from "./lens";
import Menu from "~/app/menu/menuState";
import {onNextFrame, photoFrame} from "~/app/screenshot";
import {pressed} from "~/app/playStats";
import sideways from "~/app/sideways";
import {isIslandShown} from "~/lib/scenery/island";
import type {QuickPlace} from "~/lib/game/quickPlaces";
import {getPlaceName} from "~/lib/photo/place";
import {fovOf, PhotoConfig, shareOf} from "~/lib/photo/settings";
import * as config from "~/resources/config.json";
import PhotoScreen from "./PhotoScreen";
import Selfie, {Surroundings} from "./Selfie";
import MathUtils from "~/lib/math/MathUtils";
import TerrainSystem from "~/app/systems/TerrainSystem";

/** Keys that still do what they do: to walk a little for a better place, and to look round */
const GameKeys = /^(Key[WASD]|Arrow\w+|Shift\w+)$/;
const Credit = '地圖 © OpenStreetMap 等';

/** Meters: how far is looked, in what steps, how far before a wall one stops, and no nearer to the person than `least` */
const Way = {reach: 5, step: 0.2, back: 0.3, least: 0.9};
/** Frames drawn sharp before the one that is kept: the smoothing of edges looks at those before it */
const FramesToSettle = 3;

/** Asks the map what a place is called, where the game itself has no name for it */
export type NameOf = (lat: number, lon: number) => Promise<string>;

/**
 * Photo mode of the scenery (#1405): everything but the picture is put away, one looks round and zooms, and the shutter
 * keeps the next frame as a file. Nothing of it is kept or sent by the game. What was there before comes back with `close`
 */
export default class PhotoMode implements Lens {
	public fov: number;
	private readonly screen: PhotoScreen;
	private readonly before: {yaw: number; pitch: number; isThirdPerson: boolean};
	private readonly undo: (() => void)[] = [];
	private readonly selfie: Selfie;
	private isShooting: boolean = false;
	private place: string = '';
	/** How one saw the scenery before the selfie; null without one */
	private scenery: {fov: number; yaw: number; pitch: number} = null;

	private readonly controls: ControlsSystem;

	public constructor(private readonly systemManager: SystemManager, private readonly nameOf: NameOf, private readonly onClose: () => void) {
		this.controls = systemManager.getSystem(ControlsSystem);
		const {navigator} = this.controls;
		const {yaw, pitch, isThirdPerson} = navigator;

		this.before = {yaw, pitch, isThirdPerson};
		// a picture may be higher than wide: the page stays as the phone is held
		sideways.hold('portrait');
		// as much as the game shows on a page of this shape
		const usual = getWalkFov(systemManager.getSystem(SceneSystem).objects.camera.fov, window.innerWidth / window.innerHeight);
		this.fov = fovOf(shareOf(usual));
		document.exitPointerLock?.();
		document.documentElement.classList.add('photo-on');
		navigator.lens = this;

		this.screen = new PhotoScreen({
			close: (): void => this.close(),
			shoot: (): void => this.shoot(),
			zoom: (share): void => this.zoomTo(share)
		});
		this.screen.setZoom(shareOf(this.fov));
		// before the listeners: what is pulled at the person does not reach the zoom
		this.selfie = new Selfie(this.screen, isOn => this.changeSelfie(isOn));
		this.listen();
		this.findPlace();
		pressed('photo-open');
	}

	public aim(view: View): Aim | null {
		if (Menu.open || this.controls.walkState !== 'walking') {
			// not in the middle of the frame that asks
			setTimeout(() => this.close());
			return null;
		}

		return this.selfie.isOn ? this.selfie.aim(view, this.lookAround(view), this.fov) : null;
	}

	/** For a camera that stands in front of the person: the ground there, and the walls in the way */
	private lookAround({eye}: View): Surroundings {
		const {controls} = this;
		const {reach, step, back, least} = Way;
		const heights = this.systemManager.getSystem(TerrainSystem).terrainHeightProvider;
		const scale = MathUtils.getMercatorScaleFactor(controls.getLatLon().lat);
		const feet = controls.feetHeight ?? eye.y;

		return {
			feet, scale,
			ground: (x, z): number | null => heights.getHeightGlobalInterpolated(x, z, true),
			room: (x, z, distance): number => {
				const around = controls.collision.lookAround(eye.x, eye.z, feet, reach * scale, back);

				for (let way = step; way <= distance; way += step) {
					if (around.isInWay(eye.x + x * way * scale, eye.z + z * way * scale)) {
						return Math.max(least, way - back);
					}
				}

				return distance;
			}
		};
	}

	/** The selfie begins with a view of its own; the way one saw the scenery comes back after it */
	private changeSelfie(isOn: boolean): void {
		const {navigator} = this.controls;

		if (isOn && !this.scenery) {
			this.scenery = {fov: this.fov, yaw: navigator.yaw, pitch: navigator.pitch};
			this.fov = PhotoConfig.selfie.fov;
		} else if (!isOn && this.scenery) {
			this.fov = this.scenery.fov;

			if (!navigator.ride) {
				navigator.yaw = this.scenery.yaw;
				navigator.pitch = this.scenery.pitch;
			}

			this.scenery = null;
		}

		this.showZoom();
	}

	private showZoom(): void {
		this.screen.setZoom(this.selfie.isByDistance ? this.selfie.distanceShare : shareOf(this.fov));
	}

	private zoomTo(share: number): void {
		if (this.selfie.isByDistance) {
			this.selfie.setDistance(share);
		} else {
			this.fov = fovOf(share);
		}

		this.showZoom();
	}

	private zoomBy(factor: number): void {
		this.zoomTo(this.selfie.isByDistance ? this.selfie.distanceShare - Math.log(factor) : shareOf(this.fov * factor));
	}

	private on<T extends keyof WindowEventMap>(name: T, listener: (e: WindowEventMap[T]) => void): void {
		const options = {capture: true, passive: false};

		window.addEventListener(name, listener, options);
		this.undo.push(() => window.removeEventListener(name, listener, options));
	}

	private listen(): void {
		const canvas = document.getElementById('canvas');
		const far = ({0: a, 1: b}: TouchList): number => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
		let gap = 0;

		this.on('keydown', e => {
			if (e.code === 'Escape') {
				if (!this.screen.closePicture()) {
					this.close();
				}
			} else if (GameKeys.test(e.code) || (e.target as Element)?.closest?.('input, button') || e.ctrlKey || e.metaKey || e.altKey) {
				return;
			} else if (e.code === 'Space' && !e.repeat) {
				this.shoot();
			}

			// the game has other uses for the rest
			e.stopPropagation();
		});
		this.on('wheel', e => {
			if (e.target === canvas && !this.selfie.isHit(e.clientX, e.clientY)) {
				e.stopPropagation();
				e.preventDefault();
				this.zoomBy(Math.exp(e.deltaY * 0.001));
			}
		});
		// two fingers; until both are up again nothing is looked at with the one that is left
		this.on('touchstart', e => {
			if (e.target === canvas && e.touches.length === 2 && !this.selfie.isHit(e.touches[0].clientX, e.touches[0].clientY)) {
				gap = far(e.touches);
			}
		});
		this.on('touchmove', e => {
			if (gap > 0) {
				e.stopPropagation();
				e.preventDefault();

				if (e.touches.length >= 2) {
					const now = far(e.touches);

					this.zoomBy(gap / Math.max(1, now));
					gap = now;
				}
			}
		});

		for (const name of ['touchend', 'touchcancel'] as const) {
			this.on(name, e => {
				if (e.touches.length === 0) {
					gap = 0;
				}
			});
		}
	}

	private async findPlace(): Promise<void> {
		const {lat, lon} = this.controls.getLatLon();

		this.place = getPlaceName({lat, lon}, Boolean(this.controls.ride?.seat), isIslandShown(), (config as unknown as {places: QuickPlace[]}).places);

		if (!this.place) {
			this.place = await this.nameOf(lat, lon).catch(() => '');
		}
	}

	private shoot(): void {
		if (this.isShooting || this.screen.hasPicture) {
			return;
		}

		this.isShooting = true;
		photoFrame.isSharp = true;

		const {isOn} = this.selfie;

		if (isOn) {
			this.screen.setBusy(true);
		}

		this.takeIn(FramesToSettle, isOn ? this.selfie.hold() : null);
	}

	/** `person` is there in a selfie, and comes when they are cut out */
	private takeIn(frames: number, person: Promise<void>): void {
		// a canvas is empty outside of the task that drew it
		onNextFrame(canvas => {
			// closed meanwhile
			if (this.controls.navigator.lens !== this) {
				return;
			}

			if (frames > 0) {
				this.takeIn(frames - 1, person);
				return;
			}

			photoFrame.isSharp = false;

			if (person) {
				// the scenery of now; the person may take a few seconds more
				const scenery = composePhoto(canvas);

				person.then(() => this.finish(scenery, true));
			} else {
				this.finish(canvas, false);
			}
		});
	}

	private finish(scenery: HTMLCanvasElement, isSelfie: boolean): void {
		// closed meanwhile
		if (this.controls.navigator.lens !== this) {
			return;
		}

		const picture = composePhoto(scenery, {layers: this.selfie.layers, lines: [this.place, `${PhotoConfig.mark}　${Credit}`], shadow: '#000', blur: 7});
		const fail = (): void => this.screen.say('拍不出來，再試一次');

		this.isShooting = false;
		this.selfie.letGo();

		if (isSelfie) {
			this.screen.setBusy(false);
		}

		if (!picture) {
			fail();
			return;
		}

		pressed(isSelfie ? 'selfie-shot' : 'photo-shot');
		photoFile(picture, PhotoConfig.file).then(file => this.screen.show(file, isSelfie), fail);
	}

	public close(): void {
		const {navigator} = this.controls;

		if (navigator.lens !== this) {
			return;
		}

		// the camera goes off here at the latest
		this.selfie.stop();
		navigator.lens = null;
		photoFrame.isSharp = false;

		// carried on by the train meanwhile, the way one looked is another one now
		if (!navigator.ride) {
			navigator.yaw = this.before.yaw;
			navigator.pitch = this.before.pitch;
		}

		navigator.isThirdPerson = this.before.isThirdPerson;
		this.undo.forEach(undo => undo());
		this.screen.destroy();
		document.documentElement.classList.remove('photo-on');
		sideways.hold('landscape');
		this.onClose();
	}
}

let open: PhotoMode = null;

/** Only in the scenery, and with somebody standing or sitting there */
export function openPhoto(systemManager: SystemManager, nameOf: NameOf): void {
	if (!open && systemManager.getSystem(ControlsSystem)?.walkState === 'walking' && Menu.mode === 'relax' && !Menu.open) {
		open = new PhotoMode(systemManager, nameOf, () => {
			open = null;
		});
	}
}
