import '../../partmoor/share.js';
import timing from "~/app/three/timing";
import Menu from "~/app/menu/menuState";
import styles from './FrameMeter.scss';
import {pressed} from '~/app/playStats';
import {isDebugMode} from '~/app/debug';
import {describeLastStart} from '~/app/startNotice';

const Every = 1000;
const NoticeTime = 2500;
const ShownKey = 'tiecuo-fps';

const isTyping = (): boolean =>
	document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;

/**
 * How fast it draws, in small print (#603): not shown until ` or the gear's menu asks for it (#903), a tap puts it away.
 * \\, or the gear's menu, copies the whole record, which counts all the time
 */
class FrameMeter {
	private readonly element: HTMLButtonElement;
	private isOn: boolean = readShown();
	private frames: number = 0;
	private shownAt: number = 0;
	private box: HTMLElement = null;
	private getQuality: () => string = () => '';

	public constructor() {
		this.element = document.createElement('button');
		this.element.type = 'button';
		this.element.id = 'frame-meter';
		this.element.dataset.stat = 'frame-meter';
		this.element.className = styles.meter;
		this.element.title = '每秒幾幀和畫質。點一下或按 ` 收起來，按 \\ 複製效能紀錄';
		// the game keeps the keys: Enter and space would press it again
		this.element.tabIndex = -1;
		this.element.addEventListener('click', () => this.toggle());
		this.element.hidden = true;
		document.body.append(this.element);

		window.addEventListener('keydown', e => {
			if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTyping()) {
				return;
			}

			if (e.code === 'Backquote') {
				pressed('frame-meter');
				this.toggle();
			} else if (e.code === 'Backslash') {
				pressed('copy-perf');
				this.copy();
			}
		});
		// a hidden tab draws nothing: that is no hitch
		document.addEventListener('visibilitychange', () => timing.frame(null));
		// For tools/preview.mjs
		Object.assign(window, {frameMeter: this, frameTiming: timing});
	}

	public get report(): string {
		return timing.text();
	}

	public get isShown(): boolean {
		return this.isOn;
	}

	public describe(getQuality: () => string): void {
		this.getQuality = getQuality;
	}

	public toggle(): void {
		this.isOn = !this.isOn;

		try {
			localStorage.setItem(ShownKey, this.isOn ? '1' : '0');
		} catch (e) {
			// not allowed: it is on again next time
		}
	}

	/** Straight from a tap or a key: browsers refuse the clipboard otherwise */
	public async copy(): Promise<void> {
		const report = isDebugMode ? `${this.report}\n${describeLastStart()}` : this.report;

		if (await Partmoor.copyText(report)) {
			this.notify('效能紀錄複製好了，貼給我們就行');
		} else {
			this.showText(report);
		}
	}

	private notify(words: string): void {
		const notice = document.createElement('div');
		notice.className = styles.notice;
		notice.setAttribute('role', 'status');
		notice.textContent = words;
		document.body.append(notice);
		setTimeout(() => notice.remove(), NoticeTime);
	}

	/** The clipboard was refused: the text to copy by hand */
	private showText(text: string): void {
		document.exitPointerLock?.();
		this.box?.remove();

		const box = this.box = document.createElement('div');
		const hint = document.createElement('p');
		const area = document.createElement('textarea');
		const close = document.createElement('button');
		box.className = styles.box;
		box.setAttribute('role', 'dialog');
		box.setAttribute('aria-label', '效能紀錄');
		hint.textContent = '瀏覽器不讓我們複製，請全選後自己複製：';
		area.readOnly = true;
		area.value = text;
		close.type = 'button';
		close.textContent = '關閉';
		close.dataset.stat = 'perf-box-close';
		close.addEventListener('click', () => box.remove());
		// neither the keys nor the fingers go on to the game
		for (const name of ['keydown', 'keyup', 'pointerdown', 'mousedown', 'touchstart', 'wheel']) {
			box.addEventListener(name, e => {
				e.stopPropagation();

				if ((e as KeyboardEvent).code === 'Escape') {
					box.remove();
				}
			});
		}

		box.append(hint, area, close);
		document.body.append(box);
		area.focus();
		area.select();
	}

	/** Once in every frame */
	public update(now: number): void {
		const isShown = this.isOn && !Menu.open;

		if (this.element.hidden === isShown) {
			this.element.hidden = !isShown;
		}

		++this.frames;

		if (now - this.shownAt < Every) {
			return;
		}

		// written while put away too: tools/memorygate.play.js reads the quality off it
		{
			const fps = Math.round(this.frames * 1000 / (now - this.shownAt));
			this.element.textContent = [`${fps} 幀`, this.getQuality()].filter(Boolean).join(' · ');
		}

		this.shownAt = now;
		this.frames = 0;
	}
}

function readShown(): boolean {
	try {
		return localStorage.getItem(ShownKey) === '1';
	} catch (e) {
		return false;
	}
}

export default new FrameMeter();
