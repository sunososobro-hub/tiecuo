import type {Goods, ShopView} from "../../../lib/game/foraging";
import type {Status} from "../../../lib/game/status";
import getActionDock, {Hold} from "./ActionDock";
import DeskHud, {DeskStatus} from "./DeskHud";
import {countdownText, formatTime} from "./trialArea";
import styles from "./Hud.scss";
import {isStoryMode} from "~/app/storyMode";
import {pressed} from '~/app/playStats';

const ShopKeys: [Goods, string][] = [['food', 'T'], ['water', 'Y'], ['medicine', 'B']];

/** The first day's countdown is on the screen this long at its start and at its end, seconds */
const FirstCall = 20;
const LastCall = 60;

/** The phone's news and what a neighbour says, as plain boxes over the map. Same look as `/street/` */
export default class StoryView {
	private readonly news = StoryView.box('z-index:40;top:76px;right:12px;width:min(300px,78vw);background:#f7f5efee;color:#1d2529');
	private readonly speech = StoryView.box('bottom:56px;left:50%;transform:translateX(-50%);max-width:min(82vw,440px);background:#000c;color:#fff');
	private readonly timers = new Map<HTMLElement, number>();
	private readonly status = document.createElement('button');
	private readonly line = StoryView.span(styles.status__line);
	private readonly warning = StoryView.span(styles.status__warning);
	/** The time left on the first day, and the shop one stands at */
	private readonly note = StoryView.span(styles.status__note);
	private readonly shopNote = StoryView.span(styles.status__note);
	private readonly details = document.createElement('dl');
	private detailsText = '';
	private countdownText: string = null;
	private isOpen = false;
	private readonly dock = getActionDock();
	/** A computer's screen has its own layout of the same things (#300); CSS decides which is seen */
	private readonly desk = new DeskHud({
		onEat: (): void => {
			this.onEat();
		},
		onSwitch: (): void => {
			this.onSwitch();
		},
		onSwing: (): void => {
			this.onTrigger(true);
			this.onTrigger(false);
		},
		onDetails: (): void => this.status.click()
	});
	/** The keys of the buttons made here, to take them all away at once */
	private readonly keys = new Set<string>();
	/** Set by whoever runs the game: the button or G was pressed */
	public onEat: () => void = () => {};
	/** The same for a button at a shop, or T, Y, B for food, water and medicine */
	public onTake: (goods: Goods) => void = () => {};
	/** The button or H was pressed at home */
	public onHome: () => void = () => {};
	/** The button or J was pressed beside a home */
	public onSearch: () => void = () => {};

	/** The button or the locked mouse, pressed and let go: hit what is in front, or fire for as long */
	public onTrigger: (isDown: boolean) => void = () => {};
	/** The thumb slid on while it held the button, pixels */
	public onDrag: (dx: number, dy: number) => void = () => {};
	private readonly trigger = {
		press: (isDown: boolean): void => this.onTrigger(isDown),
		drag: (dx: number, dy: number): void => this.onDrag(dx, dy)
	};
	/** The right button of the mouse: look along the gun for as long (#567) */
	public onAim: (isDown: boolean) => void = () => {};
	private canAim: boolean = false;
	/** Until then a hit does not write over a head shot or a kill, ms */
	private hitUntil: number = 0;
	/** The button or X: something else in the hands */
	public onSwitch: () => void = () => {};
	/** The button or R: a full magazine (#550) */
	public onReload: () => void = () => {};
	/** One push against those that have hold: the big button or the space bar (#543) */
	public onStruggle: () => void = () => {};
	/** The button or K: push off all those close by (#743) */
	public onPush: () => void = () => {};
	/** The button after one has died */
	public onAgain: () => void = () => {};
	private grip: {box: HTMLDivElement; done: HTMLDivElement} = null;
	private again: HTMLButtonElement = null;
	private health: {box: HTMLDivElement; fill: HTMLDivElement; text: HTMLSpanElement} = null;
	private lastHp: number = 1;

	/** Where a gun points: the middle of the picture */
	private readonly aim = StoryView.box('left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;padding:0;border-radius:50%;background:#fffc;box-shadow:0 0 0 1.5px #0009');

	/** A shot or blow that landed, around where the gun points (#550) */
	private readonly hitMark = StoryView.box('left:50%;top:50%;transform:translate(-50%,-22px);padding:0;font:700 26px/44px sans-serif;white-space:nowrap;text-shadow:0 0 3px #000,0 1px 2px #000');

	/** What is in the hands and how many rounds are left (#532) */
	private readonly ammo = StoryView.box('left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom, 0px) + 14px);padding:4px 12px;background:rgba(20,17,13,.72);color:#e8e0d0;width:max-content;max-width:calc(100vw - 300px);min-width:120px;text-align:center');

	public constructor() {
		this.ammo.className = 'story-ammo';
		// on a phone a tap on the rounds changes the magazine (#573); elsewhere the box lets everything through
		Partmoor.guardTouch([this.ammo], {during: 'walking'});
		Partmoor.press(this.ammo, {up: () => {
			pressed('story-ammo');
			this.onReload();
		}});
		this.aim.className = 'story-aim';
		this.hitMark.className = 'story-hit';
		this.news.className = 'story-news';
		this.speech.className = 'story-speech';
		this.status.className = `${styles.status} game-status`;
		this.details.className = `${styles.details} game-details`;
		this.status.hidden = this.details.hidden = true;
		this.status.setAttribute('aria-expanded', 'false');
		this.status.append(this.line, this.warning, this.note, this.shopNote);
		this.status.addEventListener('click', () => {
			this.status.blur();
			pressed('story-status');
			this.isOpen = !this.isOpen;
			this.status.setAttribute('aria-expanded', String(this.isOpen));
			this.details.hidden = !this.isOpen;
		});
		document.body.append(this.status, this.details);

		// the click that locks the pointer comes before it is locked, so it does not swing
		window.addEventListener('mousedown', e => {
			if (e.button === 0 && document.pointerLockElement && !this.status.hidden) {
				this.onTrigger(true);
			} else if (e.button === 2 && !this.status.hidden) {
				this.onAim(true);
			}
		});
		// the menu of the right button would let go of the mouse
		window.addEventListener('contextmenu', e => {
			if (this.canAim && document.body.classList.contains('walking')) {
				e.preventDefault();
			}
		});
		window.addEventListener('mouseup', e => {
			if (e.button === 0) {
				this.onTrigger(false);
			} else if (e.button === 2) {
				this.onAim(false);
			}
		});
		window.addEventListener('blur', () => {
			this.onTrigger(false);
			this.onAim(false);
		});
		document.addEventListener('pointerlockchange', () => {
			if (!document.pointerLockElement) {
				this.onTrigger(false);
				this.onAim(false);
			}
		});
	}

	private static span(className: string): HTMLSpanElement {
		const span = document.createElement('span');
		span.className = className;

		return span;
	}

	/** Asked every frame, so only a change touches the page */
	private static write(element: HTMLElement, text: string): void {
		if (element.textContent !== text) {
			element.textContent = text;
		}
	}

	/** The shop one stands at; null when there is none */
	public showShop(offer: ShopView | null): void {
		StoryView.write(this.shopNote, offer?.text ?? '');

		for (const [goods, key] of ShopKeys) {
			const found = offer?.buttons.find(b => b.goods === goods);
			this.showAction(key, found?.label ?? null, () => this.onTake(goods));
		}
	}

	/** Darkness over the map, warmer beside a lit lamp */
	private readonly dusk = StoryView.box('inset:0;z-index:5;padding:0;border-radius:0');

	public showNight(night: boolean, lit: boolean): void {
		// the sky itself gets dark, bit by bit (#534): only the warm light of one's own lamp is laid over it
		this.dusk.style.display = night && lit ? 'block' : 'none';
		this.dusk.style.backgroundColor = 'rgba(60, 36, 8, 0.3)';
	}

	/** A button at the lower right, with its key; a null label takes it away */
	public showAction(key: string, label: string | null, run: () => void, isKeyFree: boolean = false, hold: Hold = null): void {
		this.keys.add(key);
		this.dock.show(key, label, run, isKeyFree, hold);
	}

	/** One short line at the top edge, with what cannot wait under it; the rest opens with a tap */
	public showDesk(status: DeskStatus): void {
		this.desk.show(status);
	}

	public showStatus({line, warnings, rows}: Status): void {
		this.status.hidden = false;
		this.details.hidden = !this.isOpen || rows.length === 0;
		StoryView.write(this.line, line);
		StoryView.write(this.warning, warnings.join('　'));

		if (this.countdownText) {
			rows = [['天黑前', this.countdownText], ...rows];
		}

		const text = rows.join('\n');

		if (this.isOpen && this.detailsText !== text) {
			this.detailsText = text;
			this.details.replaceChildren(...rows.flatMap(row => row.map((value, i) => {
				const cell = document.createElement(i ? 'dd' : 'dt');
				cell.textContent = value;

				return cell;
			})));
		}
	}

	public hideStatus(): void {
		this.status.hidden = this.details.hidden = true;
		this.desk.hide();
		this.aim.style.display = this.ammo.style.display = this.hitMark.style.display = 'none';
		this.showBody(null);
		this.showHeld(null);
		this.showAgain(false);

		for (const key of this.keys) {
			this.dock.hide(key);
		}
	}

	/**
	 * The buttons of a fight are there while one of the dead is near; the keys always work. `held` is null for the dead player.
	 * A gun is aimed: `isAiming` shows where
	 */
	public showFight(held: string | null, {isNear, isOnlyGun, canAim, hasChoice, isGun, isAiming, canReload}: {
		isNear: boolean; isOnlyGun: boolean; canAim: boolean; hasChoice: boolean; isGun: boolean; isAiming: boolean; canReload: boolean;
	}): void {
		const isAlive = held !== null;
		this.canAim = isAlive && canAim;

		this.aim.style.display = isAlive && isGun && isAiming ? 'block' : 'none';
		const keys = window.matchMedia('(pointer: coarse)').matches ? '' : isStoryMode && !isNear ? '　WASD 走　Shift 跑　E 互動　C 蹲　V 視角　1 手機　2 今天　逗號 地圖' : `　WASD 走　Shift 跑　左鍵 ${canAim ? '射　右鍵 瞄準　R 換彈' : '打'}　K 推　E 互動　C 蹲　V 視角${hasChoice ? '　X 換' : ''}`;
		// empty hands on a phone, on a day like any other: nothing to tell
		this.ammo.style.display = isAlive && !(isStoryMode && !isNear && !isGun && !keys) ? 'block' : 'none';
		StoryView.write(this.ammo, isAlive ? held + keys : '');
		this.showAction('fire', isAlive && isNear ? (isGun ? '射' : '揮') : null, () => {}, false, this.trigger);
		this.showAction('R', isAlive && canReload && !isOnlyGun ? '換彈' : null, () => this.onReload(), isAlive && canReload);
		this.showAction('X', isAlive && hasChoice && (isNear || this.isOpen) ? '換武器' : null, () => this.onSwitch(), isAlive && hasChoice);
	}

	/** There only while one of the dead is close and a push is ready */
	public showPush(isShown: boolean): void {
		this.showAction('K', isShown ? '推' : null, () => this.onPush());
	}

	/** Health and what is left of the raincoat (null: never had one), in the lower left corner; null when there is none to show */
	public showBody(body: {hp: number; coat: number | null} | null): void {
		if (!this.health) {
			const phone = window.matchMedia('(pointer: coarse)').matches;
			const box = StoryView.box(`left:12px;bottom:${phone ? 52 : 160}px;width:112px;padding:4px 8px 6px;background:#000a;color:#fff;font-size:12px`);
			const text = document.createElement('span');
			const bar = document.createElement('div');
			const fill = document.createElement('div');
			box.className = 'story-health';
			bar.style.cssText = 'height:6px;border-radius:3px;background:#fff3;overflow:hidden';
			fill.style.cssText = 'height:100%;background:#e0453a';
			bar.append(fill);
			box.append(text, bar);
			this.health = {box, fill, text};
		}

		this.health.box.style.display = body ? '' : 'none';

		if (body) {
			// hurt: it flashes once (#619)
			if (body.hp < this.lastHp && this.health.box.getAnimations().length === 0) {
				this.health.box.animate([{filter: 'brightness(2.6)', boxShadow: '0 0 12px 4px #ff3b30'}, {}], 350);
			}

			this.lastHp = body.hp;
			this.health.fill.style.width = `${Math.ceil(body.hp * 100)}%`;
			this.health.box.dataset.full = String(body.hp >= 1);
			StoryView.write(this.health.text, body.coat === null ? '血量' : `血量　${body.coat > 0 ? `雨衣 ${body.coat}` : '雨衣破了'}`);
		}
	}

	/** @param done how far one has got at shaking them off, 0 to 1; null when nobody has hold */
	public showHeld(done: number | null): void {
		document.documentElement.classList.toggle('is-held', done !== null);

		if (done === null) {
			if (this.grip) {
				this.grip.box.style.display = 'none';
			}

			return;
		}

		if (!this.grip) {
			const box = StoryView.box('left:min(50%, calc(100% - 270px));bottom:22%;transform:translateX(-50%);z-index:40;text-align:center;padding:0;color:#fff;text-shadow:0 1px 3px #000;font-weight:700');
			const button = document.createElement('button');
			const bar = document.createElement('div');
			const fill = document.createElement('div');
			box.className = 'story-held';
			button.textContent = window.matchMedia('(pointer: coarse)').matches ? '掙脫' : '掙脫（空白鍵）';
			button.style.cssText = 'pointer-events:auto;touch-action:none;width:132px;height:132px;border-radius:50%;border:3px solid #fff;background:#a3301fdd;color:#fff;font:700 18px sans-serif;cursor:pointer';
			bar.style.cssText = 'height:8px;margin-top:8px;border-radius:4px;background:#0008;overflow:hidden';
			fill.style.cssText = 'height:100%;background:#ffd23a';
			bar.append(fill);
			box.append('被抓住了！連按掙脫', document.createElement('br'), button, bar);
			Partmoor.guardTouch([button], {during: 'walking'});
			Partmoor.press(button, {down: () => {
				pressed('story-struggle');
				this.onStruggle();
			}});
			window.addEventListener('keydown', e => {
				if (e.code === 'Space' && box.style.display !== 'none') {
					e.preventDefault();

					if (!e.repeat) {
						pressed('story-struggle');
						this.onStruggle();
					}
				}
			});
			this.grip = {box, done: fill};
		}

		this.grip.box.style.display = 'block';
		this.grip.done.style.width = `${Math.round(done * 100)}%`;
	}

	public showAgain(isShown: boolean): void {
		if (!this.again) {
			if (!isShown) {
				return;
			}

			this.again = document.createElement('button');
			this.again.className = 'story-again';
			this.again.textContent = '重來一局';
			this.again.dataset.stat = 'story-again';
			this.again.style.cssText = 'position:fixed;z-index:40;left:50%;top:60%;transform:translateX(-50%);padding:16px 34px;border-radius:14px;border:2px solid #fff;background:#a3301f;color:#fff;font:700 20px sans-serif;cursor:pointer';
			this.again.addEventListener('click', () => this.onAgain());
			document.body.appendChild(this.again);
		}

		this.again.style.display = isShown ? 'block' : 'none';
	}

	/** Hit, head shot and felled each look their own way */
	public showHit(kind: 'hit' | 'head' | 'down'): void {
		if (kind === 'hit' && performance.now() < this.hitUntil) {
			return;
		}

		this.hitUntil = kind === 'hit' ? 0 : performance.now() + 400;
		const [text, color] = {hit: ['✕', '#fff'], head: ['✕ 爆頭', '#ffd23a'], down: ['✕ 打倒', '#ff5a45']}[kind];
		StoryView.write(this.hitMark, text);
		this.hitMark.style.color = color;
		this.show(this.hitMark, kind === 'hit' ? 0.25 : 0.8);
	}

	/** The button is there when one is hungry enough or has the details open; the key always works */
	public showEat(isHungry: boolean, hasFood: boolean): void {
		this.showAction('G', isHungry || this.isOpen && hasFood ? '吃' : null, () => this.onEat(), true);
	}

	/** The button that only shows at home; null takes it away */
	public showHome(label: string | null): void {
		this.showAction('H', label, () => this.onHome());
	}

	/** The button that only shows beside a home with something to find; null takes it away */
	public showSearch(label: string | null): void {
		this.showAction('J', label, () => this.onSearch());
	}

	private static box(style: string): HTMLDivElement {
		const box = document.createElement('div');
		box.style.cssText = `position:fixed;z-index:20;display:none;pointer-events:none;padding:12px 14px;border-radius:12px;font:15px/1.5 sans-serif;${style}`;
		document.body.appendChild(box);

		return box;
	}

	private show(box: HTMLDivElement, seconds: number): void {
		box.style.display = 'block';
		clearTimeout(this.timers.get(box));
		this.timers.set(box, window.setTimeout(() => box.style.display = 'none', seconds * 1000));
	}

	public showNews(kind: string, text: string, clock: string): void {
		const title = document.createElement('b');
		title.textContent = `${kind}　${clock}`;
		title.style.cssText = 'display:block;font-size:12px;color:#a3301f';
		this.news.replaceChildren(title, text);
		this.show(this.news, 9);
	}

	public say(line: string, name: string = ''): void {
		this.speech.textContent = `${name && `${name}：`}「${line}」`;
		this.show(this.speech, 4);
	}

	/** How long until the first night: said at the start and near the end, and in the details in between */
	public countdown(secondsLeft: number, day: number): void {
		const text = countdownText(secondsLeft);
		const isPressing = secondsLeft <= LastCall || secondsLeft > day - FirstCall;

		this.countdownText = text && formatTime(secondsLeft);
		StoryView.write(this.note, text && isPressing ? text : '');
	}

	public hide(): void {
		this.news.style.display = this.speech.style.display = this.dusk.style.display = 'none';
		this.hideStatus();
	}
}
