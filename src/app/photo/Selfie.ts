import {CameraOff, CameraTrouble, createFrontCam} from '../../../partmoor/selfie/frontcam.js';
import {createCutout, CutoutLook} from '../../../partmoor/selfie/cutout.js';
import {createFigure, PhotoLayer, sceneTone} from '../../../partmoor/selfie/photo.js';
import {createPhoneTurn} from '../../../partmoor/selfie/phoneturn.js';
import type {Aim, View} from "./lens";
import type PhotoScreen from "./PhotoScreen";
import {loadPortraitPart, Portrait} from "./portraitPart";
import SelfiePanel from "./SelfiePanel";
import {getGameStorage} from "~/app/debug";
import {pressed} from "~/app/playStats";
import {onNextFrame} from "~/app/screenshot";
import {getSelfieAim, SelfieAsk} from "~/lib/photo/selfieView";
import {PhotoConfig} from "~/lib/photo/settings";

const NoticeKey = 'photo-notice';
/** Milliseconds between two looks at the light of the scenery */
const ToneEvery = 2000;

const Troubles: Record<CameraTrouble, string> = {
	denied: '沒有鏡頭權限，要在瀏覽器設定裡打開。風景照照樣能拍',
	none: '找不到鏡頭。風景照照樣能拍',
	busy: '鏡頭被別的程式用著，關掉它再試。風景照照樣能拍',
	framed: '嵌在別的網站裡開不了鏡頭，直接開 tin.jovenven.com 就可以。風景照照樣能拍',
	inside: '這個 App 裡的瀏覽器開不了鏡頭，用手機自己的瀏覽器開就可以。風景照照樣能拍',
	insecure: '這個網址開不了鏡頭。風景照照樣能拍',
	missing: '這個瀏覽器沒有鏡頭功能。風景照照樣能拍',
	failed: '鏡頭打不開，再試一次。風景照照樣能拍',
	closed: ''
};
const Offs: Record<CameraOff, string> = {closed: '', hidden: '剛才離開了畫面，鏡頭已關掉', left: '', ended: '鏡頭被系統關掉了'};

export type Surroundings = Pick<SelfieAsk, 'feet' | 'scale' | 'room' | 'ground'>;

/**
 * The selfie of photo mode (#1405): the front camera, the person without the room behind them, and the scenery there instead.
 * Nothing is asked or fetched before `toggle`. The pictures of the camera stay in this page: they go to the screen and into
 * the photo the player keeps, and nowhere else. The camera is off with every way out (partmoor `frontcam`) and with `stop`
 */
export default class Selfie {
	private readonly camera = createFrontCam({onClose: why => this.cameraOff(why)});
	private readonly cutout = createCutout(PhotoConfig.selfie.edge);
	/** Finer and far slower than `cutout`: for the one picture that is kept (#1441) */
	private portrait: Portrait = null;
	private readonly figure = createFigure({min: PhotoConfig.selfie.size[0], max: PhotoConfig.selfie.size[1]});
	private readonly turn = createPhoneTurn();
	private readonly over = document.createElement('canvas');
	private readonly panel: SelfiePanel;
	private readonly unbind: () => void;
	private readonly look = {bright: 1, smooth: 0};
	private tone: CutoutLook = {bright: 1, tint: null};
	private tonedAt: number = 0;
	private level: number = null;
	private hasFigure: boolean = false;
	private distance: number = PhotoConfig.selfie.distance[2];
	private frame: number = 0;
	/** Of the picture of the camera; 0 until there is one */
	private aspect: number = 0;
	/** From the press of the shutter until the photo is made: the person as they were then */
	private held: HTMLCanvasElement = null;

	public constructor(private readonly screen: PhotoScreen, private readonly onChange: (isOn: boolean) => void) {
		this.over.className = 'photo-person';
		this.over.dataset.photo = '';
		this.over.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:59;pointer-events:none;';
		this.panel = new SelfiePanel(screen, {
			toggle: (): void => this.toggle(),
			mirror: (): void => {
				this.figure.at.mirror = !this.figure.at.mirror;
			},
			size: (scale): void => {
				this.figure.scaleTo(scale);
			},
			bright: (value): void => {
				this.look.bright = value;
				this.applyLook();
			},
			smooth: (value): void => {
				this.look.smooth = value;
				this.applyLook();
			},
			figure: (isIn): void => {
				this.hasFigure = isIn;
				this.onChange(true);
			}
		});
		this.unbind = this.figure.bind(window, {
			active: () => this.isOn && !screen.hasPicture,
			size: () => [window.innerWidth, window.innerHeight],
			onChange: () => this.panel.setSize(this.figure.at.scale)
		});
	}

	public get isOn(): boolean {
		return this.camera.live;
	}

	/** The zoom is then how far the camera stands from the figure of the game */
	public get isByDistance(): boolean {
		return this.isOn && this.hasFigure;
	}

	public setDistance(share: number): void {
		const [near, far] = PhotoConfig.selfie.distance;

		this.distance = far + (near - far) * Math.max(0, Math.min(1, share));
	}

	public get distanceShare(): number {
		const [near, far] = PhotoConfig.selfie.distance;

		return (this.distance - far) / (near - far);
	}

	/** Is this point of the page on the person, who is moved then and not the view */
	public isHit(x: number, y: number): boolean {
		return this.isOn && this.figure.hit(x, y, window.innerWidth, window.innerHeight);
	}

	/** Straight in the press of the button: an iPhone asks for the turning of the phone only there */
	private toggle(): void {
		if (this.camera.live || this.camera.opening) {
			this.camera.close();
		} else if (this.isNoticeRead()) {
			this.start();
		} else {
			this.panel.ask(() => {
				this.keepNotice();
				this.start();
			});
		}
	}

	private isNoticeRead(): boolean {
		try {
			return getGameStorage().getItem(NoticeKey) === '1';
		} catch (e) {
			return false;
		}
	}

	private keepNotice(): void {
		try {
			getGameStorage().setItem(NoticeKey, '1');
		} catch (e) {
			// not kept: said again the next time
		}
	}

	private async start(): Promise<void> {
		this.turn.ask();
		this.panel.setState('asking');
		this.screen.say('請允許使用前鏡頭…', true);

		const loading = this.cutout.load().then(() => true, () => false);
		const [width, height] = PhotoConfig.selfie.camera;
		const {ok, why} = await this.camera.open({width, height});

		if (!ok) {
			if (why !== 'closed') {
				this.panel.setState('off');
				this.screen.say(Troubles[why], false, 9000);
			}

			return;
		}

		pressed('selfie-open');
		this.level = null;
		this.aspect = 0;
		this.turn.start();
		this.panel.setState('on');
		this.onChange(true);
		document.body.append(this.over);
		this.frame = requestAnimationFrame(() => this.draw());

		if (!this.cutout.loaded) {
			this.screen.say('去背載入中…（第一次約 2 MB）', true);
		}

		const isLoaded = await loading;

		if (this.isOn) {
			this.screen.say(isLoaded ? '' : '去背載入失敗，關掉鏡頭再試一次');

			if (isLoaded) {
				this.loadPortrait();
			}
		}
	}

	/** Behind the back of the player, who can take pictures before it is there, and where it never comes */
	private async loadPortrait(): Promise<void> {
		const {still} = PhotoConfig.selfie;

		try {
			const {createPortrait, portraitTrouble} = await loadPortraitPart();
			const trouble = portraitTrouble(still);

			if (trouble) {
				console.log(`selfie: the quick cut for photos too (${trouble})`);
			} else if (this.isOn) {
				this.portrait ??= createPortrait(still);
				await this.portrait.load();
			}
		} catch (error) {
			console.warn('selfie:', error.message);
		}
	}

	/**
	 * In the press of the shutter: the person stands still from here until `letGo`, and `layers` has them. The promise comes when
	 * they are cut out as well as this device can, and never fails: without the careful cut it is the quick one, as on the page
	 */
	public async hold(): Promise<void> {
		const {picture} = this.cutout;

		if (!this.isOn || !picture) {
			return;
		}

		this.held = document.createElement('canvas');
		this.held.width = picture.width;
		this.held.height = picture.height;
		this.held.getContext('2d').drawImage(picture, 0, 0);

		if (this.portrait?.loaded) {
			try {
				this.held = this.cutout.dress(await this.portrait.cut(this.camera.video, {guard: picture}));
			} catch (error) {
				console.warn('selfie:', error.message);
			}
		}
	}

	public letGo(): void {
		this.held = null;
	}

	private cameraOff(why: CameraOff): void {
		cancelAnimationFrame(this.frame);
		this.turn.stop();
		this.cutout.stop();
		this.portrait?.release();
		this.over.remove();
		this.over.width = this.over.height = 0;
		this.hasFigure = false;
		this.panel.setState('off');
		this.screen.say(Offs[why]);
		this.onChange(false);
	}

	private applyLook(): void {
		this.cutout.look = {bright: this.tone.bright * this.look.bright, tint: this.tone.tint, smooth: this.look.smooth, calm: PhotoConfig.selfie.calm};
	}

	private draw(): void {
		if (!this.isOn) {
			return;
		}

		this.frame = requestAnimationFrame(() => this.draw());

		const now = performance.now();
		const {video} = this.camera;
		const {over} = this;
		const sharp = Math.min(2, window.devicePixelRatio || 1);
		const [width, height] = [window.innerWidth, window.innerHeight].map(side => Math.round(side * sharp));

		if (this.screen.hasPicture || !video.videoWidth) {
			return;
		}

		if (over.width !== width || over.height !== height || this.aspect !== video.videoWidth / video.videoHeight) {
			over.width = width;
			over.height = height;
			this.aspect = video.videoWidth / video.videoHeight;
			this.figure.place(width, height, this.aspect);
			this.panel.setSize(this.figure.at.scale);
		}

		// the photo is made of what was there at the press
		if (this.held) {
			const g = over.getContext('2d');
			g.clearRect(0, 0, width, height);
			this.figure.draw(g, width, height, this.held);
			return;
		}

		if (now - this.tonedAt > ToneEvery) {
			this.tonedAt = now;
			onNextFrame(canvas => {
				// never lighter than the camera saw: what is white already would lose its shape
				this.tone = sceneTone(canvas, {most: 1});
				this.applyLook();
			});
		}

		this.cutout.step(video, now).catch(error => console.warn('selfie:', error));

		const g = over.getContext('2d');
		g.clearRect(0, 0, width, height);

		if (this.cutout.ready) {
			this.figure.draw(g, width, height, this.cutout.picture);
		}
	}

	public aim(view: View, around: Surroundings, fov: number): Aim | null {
		if (!this.isOn) {
			return null;
		}

		this.level ??= view.pitch;
		this.panel.setSeated(view.isSeated);

		return getSelfieAim(view, {
			...around, fov, turn: this.turn.step(view.seconds), level: this.level, distance: this.hasFigure ? this.distance : 0
		}, PhotoConfig.selfie);
	}

	public get layers(): PhotoLayer[] {
		const picture = this.held ?? (this.isOn ? this.cutout.picture : null);

		return picture ? [(g, width, height): void => this.figure.draw(g, width, height, picture)] : [];
	}

	public stop(): void {
		this.camera.destroy();
		this.cutout.release();
		this.portrait?.release();
		this.unbind();
		this.panel.destroy();
	}
}
