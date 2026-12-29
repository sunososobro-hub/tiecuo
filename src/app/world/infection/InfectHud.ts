import '../../../../partmoor/buttons.js';
import {formatSeconds, Infection} from "../../../lib/game/infection";
import {covers} from "../../framePace";

// 自己寫 infect HUD：只有這個模式用的計數、方向和結束畫面
const Style = `
.infect-top{position:fixed;z-index:22;left:50%;top:calc(env(safe-area-inset-top, 0px) + 12px);transform:translateX(-50%);display:flex;align-items:center;gap:14px;
box-sizing:border-box;padding:6px 16px;border-radius:12px;background:rgba(16,14,11,.78);color:#f3ead8;font:700 17px/1.4 system-ui,sans-serif;white-space:nowrap;pointer-events:none}
.infect-top b{font-size:21px;display:inline-block;transform-origin:50% 60%}
.infect-live{color:#5ee07a}
.infect-kin{color:#ff6a55}
.infect-kin b.is-up{animation:infect-up .5s ease-out}
@keyframes infect-up{35%{transform:scale(1.7)}}
.infect-nose{display:flex;align-items:center;gap:6px;font-size:14px}
@media (max-width:700px){.infect-top{gap:9px;padding:6px 10px}}
.infect-nose i{display:block;width:30px;height:30px;background:#ffd23a;clip-path:polygon(50% 0,86% 46%,62% 46%,62% 100%,38% 100%,38% 46%,14% 46%)}
.infect-say{position:fixed;z-index:22;left:50%;top:calc(env(safe-area-inset-top, 0px) + 62px);transform:translateX(-50%);width:max-content;max-width:min(720px, 70vw);
box-sizing:border-box;padding:6px 14px;border-radius:12px;background:rgba(16,14,11,.72);color:#f3ead8;font:600 15px/1.45 system-ui,sans-serif;text-align:center;pointer-events:none}
.infect-end{position:fixed;z-index:45;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(20,6,4,.72);color:#fff;font:600 18px/1.5 system-ui,sans-serif;text-align:center}
.infect-end h2{margin:0;font-size:clamp(28px, 8vh, 48px);color:#ff6a55}
.infect-end p{margin:0}
.infect-end div{display:flex;gap:12px;margin-top:8px}
.infect-end button{min-height:52px;padding:0 26px;border-radius:12px;border:2px solid #fff;background:#a3301f;color:#fff;font:700 18px system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.infect-end button + button{background:transparent}
.infect-top[hidden],.infect-say[hidden],.infect-end[hidden],.infect-nose[hidden]{display:none}
html.phone-hud.is-infect [data-dock] button[data-place='fire']{font-size:24px;font-weight:700}
html.phone-hud.is-infect [data-dock] button[data-place='fire']::after{display:none}
`;

const element = (tag: string, className: string, parent: HTMLElement = document.body): HTMLElement => {
	const made = document.createElement(tag);
	made.className = className;
	parent.append(made);

	return made;
};

/** Asked every frame, so only a change touches the page */
const write = (to: HTMLElement, text: string): void => {
	if (to.textContent !== text) {
		to.textContent = text;
	}
};

/** What one sees while playing the first of the dead (#728): how many are left, the time, where it smells of people, and the end */
export default class InfectHud {
	private readonly top = element('div', 'infect-top');
	private readonly living = element('span', 'infect-live', this.top);
	private readonly left = element('b', '', this.living);
	private readonly kin = element('span', 'infect-kin', this.top);
	private readonly dead = element('b', '', this.kin);
	/** The others of the dead at the last look; null before the first */
	private had: number = null;
	private readonly clock = element('span', '', this.top);
	private readonly nose = element('span', 'infect-nose', this.top);
	private readonly arrow = element('i', '', this.nose);
	private readonly far = element('span', '', this.nose);
	private readonly line = element('div', 'infect-say');
	private readonly end = element('div', 'infect-end');
	private readonly title = element('h2', '', this.end);
	private readonly result = element('p', '', this.end);
	private sayLeft: number = 0;

	public constructor(onAgain: () => void, onHome: () => void) {
		const style = document.createElement('style');
		style.textContent = Style;
		document.head.append(style);
		this.living.prepend('活人 ');
		this.kin.prepend('同伴 ');
		this.line.setAttribute('role', 'status');
		this.end.setAttribute('role', 'dialog');
		const buttons = element('div', '', this.end);

		for (const [label, run] of [['再玩一次', onAgain], ['回首頁', onHome]] as const) {
			const button = element('button', '', buttons) as HTMLButtonElement;
			button.type = 'button';
			button.textContent = label;
			button.addEventListener('click', run);
		}

		this.hide();
	}

	/** One line under the numbers, for so many seconds */
	public say(text: string, seconds: number): void {
		write(this.line, text);
		this.sayLeft = seconds;
	}

	/**
	 * @param count the living and the other dead of the whole island
	 * @param smell where the nearest of them is: radians to the right of straight ahead, and metres; null for nobody
	 */
	public show(
		game: Infection, count: {live: number; dead: number}, smell: {turn: number; far: number} | null, result: {best: number; isNew: boolean} | null,
		seconds: number, isOffList: boolean = false
	): void {
		document.documentElement.classList.add('is-infect');
		this.sayLeft -= seconds;
		this.top.hidden = false;
		this.line.hidden = this.sayLeft <= 0 || game.isOver;
		write(this.left, count.live.toLocaleString('en-US'));
		write(this.dead, count.dead.toLocaleString('en-US'));

		if (this.had !== null && count.dead > this.had) {
			// taken off and put on again, so that it jumps each time
			this.dead.classList.remove('is-up');
			void this.dead.offsetWidth;
			this.dead.classList.add('is-up');
		}

		this.had = count.dead;
		write(this.clock, formatSeconds(game.time));
		this.nose.hidden = smell === null;

		if (smell) {
			this.arrow.style.transform = `rotate(${smell.turn}rad)`;
			write(this.far, `${Math.round(smell.far)} 公尺`);
		}

		if (game.isOver && this.end.hidden) {
			this.title.textContent = '全島感染';
			this.result.textContent = `你感染 ${game.mine.toLocaleString('en-US')} 人・花了 ${formatSeconds(game.time)}` +
				(result ? result.isNew ? '，最快紀錄！' : `（最快 ${formatSeconds(result.best)}）` : '') +
				(isOffList ? '　改過同伴設定，不列入排行榜' : '');
			document.exitPointerLock?.();
		}

		this.end.hidden = !game.isOver;
		covers.set(this, game.isOver ? 'part' : null);
	}

	public hide(): void {
		document.documentElement.classList.remove('is-infect');
		this.top.hidden = this.line.hidden = this.end.hidden = true;
		covers.set(this, null);
	}
}
