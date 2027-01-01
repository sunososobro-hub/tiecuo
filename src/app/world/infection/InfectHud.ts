import '../../../../partmoor/buttons.js';
import {formatSeconds, Infection} from "../../../lib/game/infection";
import {farWords, Heat, sureness, Sureness} from "../../../lib/game/heat";
import {covers} from "../../framePace";
import {pressed} from '~/app/playStats';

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
.infect-end button{min-height:52px;padding:0 26px;border-radius:var(--ui-radius,10px);border:1px solid var(--ui-line,#fff5);background:var(--ui-accent,#b3261e);color:#fff;font:700 18px system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.infect-end button + button{background:transparent}
.infect-coach{position:fixed;z-index:35;left:50%;top:calc(env(safe-area-inset-top, 0px) + 62px);transform:translateX(-50%);display:flex;align-items:center;gap:10px;
width:max-content;max-width:min(520px, 70vw);box-sizing:border-box;padding:6px 8px 6px 14px;border-radius:12px;background:rgba(16,14,11,.86);color:#f3ead8;font:700 18px/1.45 system-ui,sans-serif;pointer-events:none}
.infect-coach i{display:block;width:40px;height:40px;background:#ffd23a;clip-path:polygon(50% 0,92% 48%,66% 48%,66% 100%,34% 100%,34% 48%,8% 48%)}
.infect-coach i[hidden]{display:none}
.infect-coach button{pointer-events:auto;touch-action:none;white-space:nowrap;min-height:40px;padding:0 12px;border:1px solid #fff7;border-radius:8px;background:transparent;color:inherit;font:600 13px system-ui,sans-serif;cursor:pointer}
html[data-coach='bite'] [data-dock] button[data-action='fire']{animation:infect-ring 1s ease-in-out infinite alternate}
@keyframes infect-ring{from{box-shadow:0 0 0 2px #ffd23a}to{box-shadow:0 0 0 9px #ffd23a55}}
.infect-first{position:fixed;z-index:36;left:50%;top:34%;transform:translate(-50%,-50%);color:#ff4a36;font:900 clamp(40px, 15vh, 96px)/1 system-ui,sans-serif;font-style:italic;white-space:nowrap;
text-shadow:0 3px 0 #2a0500,0 0 24px #000a;pointer-events:none;animation:infect-first 2.4s ease-out forwards}
@keyframes infect-first{0%{transform:translate(-50%,-50%) scale(2.4);opacity:0}10%{transform:translate(-50%,-50%) scale(1);opacity:1}80%{opacity:1}100%{opacity:0}}
.infect-puff{position:fixed;z-index:21;transform:translate(-50%,-100%);white-space:nowrap;padding:4px 10px;border-radius:12px;background:#fffdf5;color:#221a12;font:700 14px/1.4 system-ui,sans-serif;pointer-events:none}
html[data-coach] .infect-say{top:calc(env(safe-area-inset-top, 0px) + 120px)}
.infect-coach[hidden],.infect-puff[hidden],.infect-top[hidden],.infect-say[hidden],.infect-end[hidden],.infect-heard[hidden],.infect-nose[hidden]{display:none}
.infect-heard{position:fixed;z-index:21;inset:0;pointer-events:none;opacity:0;animation:infect-heard 1.6s ease-out}
@keyframes infect-heard{0%,35%{opacity:1}100%{opacity:0}}
html.phone-hud.is-infect [data-dock] button[data-place='fire']{font-size:24px;font-weight:700}
html.phone-hud.is-infect [data-dock] button[data-place='fire']::after{display:none}
`;

/** What is said when the signs get surer */
const Surer: Record<Sureness, string> = {
	0: '', 1: `最後 ${Heat.few} 人：跟著箭頭走，大地圖圈出他們在哪`, 2: '越來越近了：箭頭旁邊寫了大約多遠',
	3: `最後 ${Heat.last} 人：躲著的也會出現在小地圖上`
};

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
	/** How sure the signs were at the last look: each time they get surer it is said once (#811) */
	private sure: Sureness = null;
	/** The edge of the screen lights toward what was heard, for those who play with the sound off too */
	private readonly ear = element('div', 'infect-heard');
	private taughtEye: boolean = false;
	private readonly line = element('div', 'infect-say');
	private readonly end = element('div', 'infect-end');
	private readonly title = element('h2', '', this.end);
	private readonly result = element('p', '', this.end);
	private sayLeft: number = 0;
	private readonly lesson = element('div', 'infect-coach');
	private readonly pointer = element('i', '', this.lesson);
	private readonly step = element('span', '', this.lesson);
	private readonly puffs: HTMLElement[] = [];
	/** Called when the lessons are waved off */
	public onSkip: () => void = null;

	public constructor(onAgain: () => void, onHome: () => void) {
		const style = document.createElement('style');
		style.textContent = Style;
		document.head.append(style);
		this.living.prepend('活人 ');
		this.kin.prepend('同伴 ');
		this.line.setAttribute('role', 'status');
		this.end.setAttribute('role', 'dialog');
		const buttons = element('div', '', this.end);

		for (const [label, run, stat] of [['再玩一次', onAgain, 'infect-again'], ['回首頁', onHome, 'infect-home']] as const) {
			const button = element('button', '', buttons) as HTMLButtonElement;
			button.type = 'button';
			button.textContent = label;
			button.dataset.stat = stat;
			button.addEventListener('click', run);
		}

		const skip = element('button', '', this.lesson) as HTMLButtonElement;
		skip.type = 'button';
		skip.textContent = window.matchMedia('(pointer: coarse)').matches ? '略過' : '略過（Enter）';
		Partmoor.guardTouch([skip], {during: 'walking'});
		Partmoor.press(skip, {up: () => {
			pressed('coach-skip');
			this.onSkip?.();
		}});
		window.addEventListener('keydown', e => {
			if (e.code === 'Enter' && !e.repeat && !this.lesson.hidden) {
				pressed('coach-skip');
				this.onSkip?.();
			}
		});
		this.hide();
	}

	/** One thing to do, with an arrow to where when `turn` is given (radians to the right of straight ahead); null takes it away */
	public coach(step: string | null, text: string = '', turn: number | null = null): void {
		this.lesson.hidden = step === null;
		this.pointer.hidden = turn === null;

		if (step === null) {
			delete document.documentElement.dataset.coach;
			return;
		}

		document.documentElement.dataset.coach = step;
		write(this.step, text);

		if (turn !== null) {
			this.pointer.style.transform = `rotate(${turn}rad)`;
		}
	}

	/** Something was heard, `turn` radians to the right of straight ahead: no metres, gone in a moment */
	public heard(turn: number): void {
		const x = Math.round(50 + 50 * Math.sin(turn));
		const y = Math.round(50 - 50 * Math.cos(turn));
		this.ear.style.background = `radial-gradient(circle at ${x}% ${y}%, rgba(255,176,42,.8), rgba(255,90,0,.25) 18%, transparent 34%)`;
		// taken off and put on again, so that it lights each time
		this.ear.style.animation = 'none';
		void this.ear.offsetWidth;
		this.ear.style.animation = '';
		this.ear.hidden = false;
	}

	/** The words across the screen at the first one caught */
	public firstBlood(): void {
		const words = element('div', 'infect-first');
		words.textContent = 'First Blood';
		setTimeout(() => words.remove(), 2400);
	}

	/** What those out of breath say, over their heads */
	public bubbles(all: {x: number; y: number; text: string}[]): void {
		while (this.puffs.length < all.length) {
			this.puffs.push(element('div', 'infect-puff'));
		}

		this.puffs.forEach((puff, i) => {
			const one = all[i];
			puff.hidden = !one;

			if (one) {
				write(puff, one.text);
				puff.style.left = `${one.x}px`;
				puff.style.top = `${one.y}px`;
			}
		});
	}

	/** One line under the numbers, for so many seconds */
	public say(text: string, seconds: number): void {
		write(this.line, text);
		this.sayLeft = seconds;
	}

	/**
	 * @param count the living and the other dead of the whole island
	 * @param smell which way the nearest of them is, radians to the right of straight ahead, and how far: only shown for the last few, the
	 * surer the fewer are left (#811); null for nobody
	 */
	public show(
		game: Infection, count: {live: number; dead: number}, smell: {turn: number; metres: number; isPerson: boolean} | null, result: {best: number; isNew: boolean} | null,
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
		// no arrow to follow till there are so few that one might never find them
		const sure = sureness(count.live);
		this.nose.hidden = smell === null || sure === 0;

		if (!this.nose.hidden) {
			this.arrow.style.transform = `rotate(${smell.turn}rad)`;
			write(this.far, farWords(smell.metres, sure, smell.isPerson));
		}

		if (this.sure !== null && sure > this.sure && !game.isOver) {
			this.say(Surer[sure], 6);
		}

		this.sure = sure;

		// once, when nothing else is being said
		if (!this.taughtEye && this.lesson.hidden && this.line.hidden && !game.isOver && game.time > 1) {
			this.taughtEye = true;
			this.say(window.matchMedia('(pointer: coarse)').matches ? '找不到人？按「獵人眼」看足跡和方向。' : '找不到人？按 R「獵人眼」看足跡和方向。', 6);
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
		this.top.hidden = this.line.hidden = this.end.hidden = this.ear.hidden = true;
		this.coach(null);
		this.bubbles([]);
		covers.set(this, null);
	}
}
