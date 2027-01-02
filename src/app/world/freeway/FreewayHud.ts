// The screen of 「國道」 (#1566): score, what just happened, the button for the headlights and the ones after the end

import {FreewayRules, FreewayState} from "../../../lib/game/freeway";

const Box = 'position:fixed;z-index:20;color:#fff;font:600 16px/1.4 sans-serif;text-shadow:0 1px 3px #000;pointer-events:none;';
const Button = 'pointer-events:auto;border:1px solid #fff8;border-radius:10px;background:#000a;color:#fff;font:600 16px sans-serif;padding:12px 18px;margin:4px;touch-action:none;';
/** Seconds a sentence stays */
const Stays = 3000;

const create = (tag: string, css: string, parent: HTMLElement, text: string = ''): HTMLElement => {
	const element = document.createElement(tag);

	element.style.cssText = css;
	element.textContent = text;
	parent.appendChild(element);

	return element;
};

export default class FreewayHud {
	private readonly root: HTMLElement;
	private readonly score: HTMLElement;
	private readonly line: HTMLElement;
	private readonly light: HTMLElement;
	private readonly end: HTMLElement;
	private readonly endText: HTMLElement;
	private readonly autoButton: HTMLElement;
	private said: number = 0;
	private state: FreewayState = null;
	private until: number = 0;

	public constructor(on: {flash: () => void; auto: () => void; again: () => void; home: () => void}) {
		const root = create('div', Box + 'inset:0;', document.body);
		this.root = root;

		const button = (parent: HTMLElement, text: string, run: () => void, css: string = ''): HTMLElement => {
			const element = create('button', Button + css, parent, text);

			element.addEventListener('pointerdown', e => {
				e.stopPropagation();
				e.preventDefault();
				run();
			});

			return element;
		};

		this.light = create('div', 'position:absolute;inset:0;background:#fff;opacity:0;transition:opacity .25s;', root);
		this.score = create('div', 'position:absolute;top:44px;left:50%;transform:translateX(-50%);white-space:nowrap;', root);
		this.line = create('div', 'position:absolute;top:76px;left:0;right:0;text-align:center;font-size:20px;', root);
		// above the pedals, under the right thumb
		button(root, FreewayRules.words.flash, on.flash, 'position:absolute;right:12px;bottom:46%;min-width:96px;min-height:56px;');
		this.autoButton = button(root, FreewayRules.words.autoOn, on.auto, 'position:absolute;left:8px;top:6px;padding:8px 14px;');
		this.end = create('div', 'position:absolute;top:38%;left:0;right:0;text-align:center;display:none;', root);
		this.endText = create('div', 'font-size:22px;margin-bottom:8px;', this.end);
		button(this.end, FreewayRules.words.again, on.again);
		button(this.end, FreewayRules.words.home, on.home);
	}

	public setShown(isShown: boolean): void {
		this.root.style.display = isShown ? '' : 'none';
	}

	public say(text: string | null): void {
		this.line.textContent = text ?? '';
		this.until = text ? Infinity : 0;
	}

	public flash(): void {
		this.light.style.opacity = '0.25';
		setTimeout(() => this.light.style.opacity = '0', 90);
	}

	public close(): void {
		this.end.style.display = 'none';
		this.said = 0;
	}

	public show(state: FreewayState): void {
		if (this.state !== state) {
			this.state = state;
			this.said = 0;
			this.close();
		}

		const km = (state.length - state.s) / 1000;

		this.score.textContent = `${state.score} 分　連續 ${state.streak}　還有 ${km.toFixed(1)} 公里`;
		this.autoButton.textContent = state.isAuto ? FreewayRules.words.autoOff : FreewayRules.words.autoOn;

		if (state.said !== this.said) {
			this.said = state.said;
			this.line.textContent = FreewayRules.words[state.word];
			this.until = performance.now() + Stays;
		} else if (performance.now() > this.until) {
			this.line.textContent = state.isAuto ? FreewayRules.words.auto : '';
		}

		if (state.over && this.end.style.display === 'none') {
			this.endText.textContent = `${FreewayRules.words[state.over]}　${state.score} 分`;
			this.end.style.display = 'block';
		}
	}
}
