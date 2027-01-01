import createCover, {Cover, BackStyle, BackText} from "~/app/three/gardenCover";
import type {GardenRecord} from "~/app/three/gardenRecord";
import type {GardenLife} from "~/app/three/gardenLife";
import {createStatus, GardenState, GardenStatus, put} from "~/app/three/gardenStatus";
import {SnorkelConfig} from "~/lib/scenery/snorkel";

// The way into the garden and out again (#1118). The garden is a page of its own in an iframe (abyssal-garden/): it is
// made ready out of sight and stands still there, so going under only fades it in. Whoever goes under before that waits behind
// the colour of water (gardenCover.ts), not in the water of the reef. The game stands still and is silent all the while

interface Game {
	pause(isPaused: boolean): void;
	/** The swimmer is back at the surface, looking ahead */
	comeUp(): void;
	/** Only on a phone: what is remembered of the garden there. It also has no Esc, so the way back is a button */
	record?: GardenRecord;
	/** The fish and turtles of the library for it (gardenLife.ts). Nothing waits for them */
	loadLife?(): Promise<GardenLife>;
}

export interface Door {
	/** It can be entered at once */
	readonly isReady: boolean;
	/** It can be entered, though one may have to wait for it */
	readonly isOpen: boolean;
	readonly status: Readonly<GardenStatus>;
	/** Only what takes little memory is made ready, until `prepare` is called for the whole */
	readonly isLight: boolean;
	/** Starts to make it ready, once. `isLight`: the page, the shaders and the big models, not yet the world (#1281) */
	prepare(isLight?: boolean): void;
	/** Lets go of the graphics card and the memory, unless one is in */
	release(): void;
	/** Goes in as soon as it is ready. Resolves when one is back */
	enter(): Promise<void>;
}

/** abyssal-garden/bridge */
type Garden = Window & {enterGarden?: () => void; parkGarden?: () => void; closeGarden?: () => void; hurryGarden?: () => void; growGarden?: () => void; giveLife?: (life: GardenLife) => void};

/** Milliseconds */
const Fade = 400;
const HintTime = 12000;
/** The first pictures of the game after standing still are drawn behind the garden */
const Settle = 250;
const wait = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));

export default function createDoor(game: Game): Door {
	/** `failed`: never again on this page, there is the water of reef/reef.ts */
	let state: GardenState = 'none';
	const status = createStatus();
	let began = 0;
	let isHurried = false;
	let isLight = false;
	/** The page was opened for the light part: each time it loads it waits to be told to go on */
	let isToldToGrow = false;
	let frame: HTMLIFrameElement = null;
	let late = 0;
	/** Lets the one who is in, or waits, out again */
	let leave: () => void = null;
	/** Tells the one who waits that it is ready */
	let arrive: () => void = null;
	let life: GardenLife = null;
	let isLifeWanted = false;

	const garden = (): Garden => frame.contentWindow as Garden;

	/** As often as one likes: each page takes the first it gets, and one that loads anew has none */
	const giveLife = (): void => {
		if (life && frame) {
			garden()?.giveLife?.(life);
		}
	};
	const fetchLife = (): void => {
		if (isLifeWanted || !game.loadLife) {
			return;
		}

		isLifeWanted = true;
		game.loadLife().then(got => {
			life = got;
			giveLife();
		}).catch(error => console.error('garden life:', error));
	};

	const drop = (next: GardenState): void => {
		const old = frame;

		clearTimeout(late);
		window.removeEventListener('message', onMessage);
		state = next;
		frame = null;
		game.record?.hold(false);

		try {
			(old?.contentWindow as Garden)?.closeGarden?.();
		} finally {
			old?.remove();
		}
	};
	const fail = (why: string): void => {
		console.error('garden:', why);
		status.why = why;

		if (state === 'in') {
			state = 'failed';
			leave();
		} else {
			drop('failed');
			leave?.();
		}
	};
	const expect = (): void => {
		clearTimeout(late);

		// it stands still until someone wades in
		if (isLight) {
			return;
		}

		// a tab nobody looks at gets on slowly, and that is no fault
		late = window.setTimeout(() => document.hidden ? expect() : fail('late'), SnorkelConfig.garden.seconds * 1000);
	};
	/** From the light part to the whole. What may take the page down is remembered from here on */
	const grow = (): void => {
		isLight = false;
		began = performance.now();
		game.record?.hold(true);
		garden()?.growGarden?.();
		expect();
	};
	const start = (): void => {
		garden().enterGarden();
		garden().focus();
	};

	function onMessage(e: MessageEvent): void {
		if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin) {
			return;
		}

		const what = e.data?.garden;

		if (what === 'ready') {
			clearTimeout(late);

			// he loads the page anew for another level of detail, also while one is in
			if (state === 'in') {
				start();
			} else {
				state = 'ready';
				status.took = (performance.now() - began) / 1000;
				arrive?.();
			}
		} else if (what === 'step') {
			status.step = String(e.data.what);
			status.share = Number(e.data.share) || 0;
			giveLife();

			// the page may have come after one waded in, or went under
			if (isToldToGrow && !isLight) {
				garden().growGarden?.();
			}

			if (isHurried) {
				garden().hurryGarden?.();
			}
		} else if (what === 'surface' && state === 'in') {
			leave();
		} else if (what === 'failed') {
			// the graphics card gave up, or it is no fun at this pace: not again on this phone
			const why = String(e.data.why || what);

			game.record?.fail(why);
			fail(why);
		}
	}

	/** From fading in to being back on the island */
	const visit = async (left: Promise<void>, cover: Cover): Promise<void> => {
		let hint: HTMLElement = null;
		let hintEnd = 0;
		let back: HTMLElement = null;

		state = 'in';

		try {
			start();
			frame.style.pointerEvents = 'auto';
			frame.style.opacity = '1';
			hint = put('div', 'position:fixed;left:50%;bottom:7%;transform:translateX(-50%);width:max-content;max-width:90%;box-sizing:border-box;z-index:99991;pointer-events:none;padding:8px 16px;border-radius:8px;' +
				'background:#03131cb3;color:#e8fbff;font:600 15px/1.6 system-ui,sans-serif;text-align:center',
			game.record ? '按住往前游 · 滑動轉方向 · 多按一指加速 · 往上游到水面就回島上' :
				'點一下畫面用滑鼠看 · WASD 游 · Q 下潛 · E 上浮 · Shift 加速 · 浮到水面就回島上');
			hintEnd = window.setTimeout(() => hint.remove(), HintTime);

			if (game.record) {
				back = put('button', BackStyle, BackText);
				back.dataset.garden = 'back';
				back.onclick = leave;
			}

			await left;
		} catch (error) {
			console.error('garden:', error);
			status.why = String(error);
			state = 'failed';
		} finally {
			const isFine = (state as GardenState) === 'in';
			// not while another level of detail is on its way
			const isWhole = isFine && !!garden().parkGarden;

			clearTimeout(hintEnd);
			hint?.remove();
			back?.remove();
			frame.style.pointerEvents = 'none';

			if (isWhole) {
				garden().parkGarden();
			}

			window.focus();
			game.comeUp();
			game.pause(false);
			await wait(Settle);
			// the island comes up through the garden, not the colour
			cover.remove();
			frame.style.opacity = '0';
			await wait(Fade + 50);

			if (isWhole) {
				state = 'ready';
			} else {
				drop(isFine ? 'none' : 'failed');
			}
		}
	};

	return {
		get isReady(): boolean {
			return state === 'ready';
		},

		get isOpen(): boolean {
			return state === 'ready' || state === 'loading';
		},

		get isLight(): boolean {
			return state === 'loading' && isLight;
		},

		get status(): GardenStatus {
			status.state = state;
			return status;
		},

		prepare(asLight: boolean = false): void {
			if (state !== 'none') {
				if (this.isLight && !asLight) {
					grow();
				}

				return;
			}

			state = 'loading';
			began = performance.now();
			isHurried = false;
			fetchLife();
			isLight = isToldToGrow = asLight;
			Object.assign(status, createStatus());

			if (!isLight) {
				game.record?.hold(true);
			}

			window.addEventListener('message', onMessage);
			// not `display: none`, or it would have no size to make its pictures for
			frame = put('iframe', 'position:fixed;inset:0;z-index:99990;width:100%;height:100%;border:0;background:#03202e;' +
				`opacity:0;pointer-events:none;transition:opacity ${Fade}ms`) as HTMLIFrameElement;
			frame.tabIndex = -1;
			frame.allow = 'autoplay; fullscreen';
			frame.onload = (): void => {
				// again for every other level of detail
				if (state === 'ready') {
					state = 'loading';
				}

				expect();

				// a page that is not there may still answer, with another one
				if (!frame.contentDocument?.getElementById('c')) {
					fail('page');
				}
			};
			frame.src = `garden/index.html?from=${SnorkelConfig.garden.enter.join(',')}${isLight ? '&wait' : ''}`;
			expect();
		},

		release(): void {
			if (!leave && (state === 'loading' || state === 'ready')) {
				drop('none');
			}
		},

		async enter(): Promise<void> {
			if (leave || !this.isOpen) {
				return;
			}

			this.prepare();

			const since = performance.now();
			const cover = createCover(!!game.record);
			let isLeft = false;
			const left = new Promise<void>(done => leave = (): void => {
				isLeft = true;
				done();
			});

			game.pause(true);

			try {
				document.exitPointerLock?.();

				if (state === 'loading') {
					const ready = new Promise<void>(done => arrive = done);

					isHurried = true;
					garden()?.hurryGarden?.();
					cover.wait(this.status, leave);
					await Promise.race([ready, left]);
					cover.clear();
				}

				if (state === 'ready' && !isLeft) {
					status.waited = (performance.now() - since) / 1000;
					await visit(left, cover);
				} else {
					// one who gave up waiting is at the surface; without the garden one swims on where one was
					if (state !== 'failed') {
						game.comeUp();
					}

					game.pause(false);
					await wait(Settle);
				}
			} finally {
				leave = arrive = null;
				cover.remove(true);
			}
		}
	};
}
