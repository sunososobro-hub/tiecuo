import {Duel, Role} from "../../../lib/game/duel";
import {covers} from "../../framePace";
import {formatSeconds} from "../../../lib/game/infection";

// 自己寫 duel HUD：dash 是角落的儀表板，這條只有兩人連線用，放在中間那行字下面
const Style = `
.duel-bar{position:fixed;z-index:22;left:50%;top:calc(env(safe-area-inset-top, 0px) + 58px);transform:translateX(-50%);display:flex;align-items:center;gap:12px;
box-sizing:border-box;padding:5px 14px;border-radius:12px;background:rgba(74,16,10,.86);color:#fff;font:700 15px/1.4 system-ui,sans-serif;white-space:nowrap;pointer-events:none}
.duel-bar i{display:block;width:22px;height:22px;background:#ffd23a;clip-path:polygon(50% 0,86% 46%,62% 46%,62% 100%,38% 100%,38% 46%,14% 46%)}
.duel-say{position:fixed;z-index:22;left:50%;top:calc(env(safe-area-inset-top, 0px) + 98px);transform:translateX(-50%);width:max-content;max-width:min(560px, 60vw);
box-sizing:border-box;padding:6px 14px;border-radius:12px;background:rgba(16,14,11,.8);color:#fff;font:600 15px/1.45 system-ui,sans-serif;text-align:center;pointer-events:none}
.duel-end{position:fixed;z-index:46;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(20,6,4,.8);color:#fff;font:600 18px/1.5 system-ui,sans-serif;text-align:center}
.duel-end h2{margin:0;font-size:clamp(28px, 8vh, 48px);color:#ffd23a}
.duel-end p{margin:0}
.duel-end div{display:flex;gap:12px;margin-top:8px}
.duel-end button{min-height:52px;padding:0 22px;border-radius:var(--ui-radius,10px);border:1px solid var(--ui-line,#fff5);background:var(--ui-accent,#b3261e);color:#fff;font:700 18px system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.duel-end button + button{background:transparent}
html.is-duel .infect-top,html.is-duel .infect-say{display:none}
.duel-bar[hidden],.duel-say[hidden],.duel-end[hidden],.duel-bar i[hidden]{display:none}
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

export interface DuelView {
	role: Role;
	/** null while waiting for the other one */
	left: number | null;
	/** ms until teeth count, 0 when they do */
	head: number;
	/** The other one: metres, and radians to the right of straight ahead */
	far: number | null;
	turn: number;
	bites: number;
	shots: number;
	isOtherThere: boolean;
}

export default class DuelHud {
	private readonly bar = element('div', 'duel-bar');
	private readonly arrow = element('i', '', this.bar);
	private readonly far = element('span', '', this.bar);
	private readonly clock = element('span', '', this.bar);
	private readonly hurt = element('span', '', this.bar);
	private readonly line = element('div', 'duel-say');
	private readonly over = element('div', 'duel-end');
	private readonly title = element('h2', '', this.over);
	private readonly reason = element('p', '', this.over);
	private sayLeft: number = 0;

	public constructor(onAgain: () => void, onHome: () => void) {
		const style = document.createElement('style');
		style.textContent = Style;
		document.head.append(style);
		this.line.setAttribute('role', 'status');
		this.over.setAttribute('role', 'dialog');
		this.over.setAttribute('aria-modal', 'true');
		const buttons = element('div', '', this.over);

		for (const [label, run] of [['再玩一場', onAgain], ['回首頁', onHome]] as const) {
			const button = element('button', '', buttons) as HTMLButtonElement;
			button.type = 'button';
			button.textContent = label;
			button.addEventListener('click', run);
		}

		this.over.hidden = true;
		this.hide();
	}

	public say(text: string, seconds: number): void {
		write(this.line, text);
		this.sayLeft = seconds;
	}

	/** Goes on after the round is given up too: the last line stays its time */
	public pass(seconds: number): void {
		this.sayLeft -= seconds;
		this.line.hidden = this.sayLeft <= 0 || !this.over.hidden;
	}

	public show({role, left, head, far, turn, bites, shots, isOtherThere}: DuelView): void {
		document.documentElement.classList.add('is-duel');
		this.bar.hidden = !this.over.hidden;
		this.arrow.hidden = far === null;
		this.arrow.style.transform = `rotate(${turn.toFixed(2)}rad)`;
		const other = role === 'zombie' ? '倖存者' : '殭屍';
		write(this.far, !isOtherThere ? `${other}斷線中` : left === null || far === null ? `等${other}載入` : `${other} ${Math.round(far)} 公尺`);
		write(this.clock, left === null ? '' : head > 0 ? `${Math.ceil(head / 1000)} 秒後開始` : formatSeconds(left / 1000));
		write(this.hurt, role === 'zombie' ? `咬到 ${bites}/${Duel.bites}・中彈 ${shots}/${Duel.shots}` : `被咬 ${bites}/${Duel.bites}`);
	}

	public end(isWon: boolean, reason: string): void {
		this.title.textContent = isWon ? '你贏了' : '你輸了';
		this.reason.textContent = reason;
		this.over.hidden = false;
		this.bar.hidden = this.line.hidden = true;
		covers.set(this, 'part');
		document.exitPointerLock?.();
	}

	public hide(): void {
		document.documentElement.classList.remove('is-duel');
		this.bar.hidden = this.line.hidden = true;
	}
}
