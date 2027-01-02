// What one sees of 「跑山計分」 (#1442): time, marks and the way left, what marks were just taken off for, flags over the two ends, the result
// 自己寫 run hud：partmoor `dash` 是角落的儀表板，這裡是上面一行、扣分字和結算；名次用的 `boardview` 要連線
import {Fault, FaultNames, RunRules, toClock, toWay} from "~/lib/game/run";
import {HelpLevel, HelpNames} from "~/lib/game/rideHelp";
import styles from './RunHud.scss';

/** Seconds something told stays */
const ToldFor = 2.6;
/** Pixels from the top */
const FlagTop = 92;

interface Place {x: number; y: number; away: number}

interface View {
	/** 3, 2, 1, or null */
	count: number | null;
	score: number | null;
	seconds: number;
	left: string;
	warning: string | null;
	start: Place | null;
	finish: Place | null;
	back: Place | null;
}

export interface Shown {
	result: PartmoorRunResult;
	level: HelpLevel;
	best: {score: number; seconds: number} | null;
	isBest: boolean;
	name: string;
}

const create = (className: string, parent: HTMLElement, tag: string = 'div'): HTMLElement => {
	const element = document.createElement(tag);
	element.className = className;
	parent.append(element);

	return element;
};

const write = (element: HTMLElement, text: string | null): void => {
	const shown = text ?? '';

	if (element.textContent !== shown) {
		element.textContent = shown;
	}

	if (element.hidden !== !shown) {
		element.hidden = !shown;
	}
};

export default class RunHud {
	private readonly root = create(styles.root, document.body);
	private readonly bar = create(styles.bar, this.root);
	private readonly score = create(styles.score, this.bar, 'b');
	private readonly time = create('', this.bar, 'span');
	private readonly left = create('', this.bar, 'span');
	/** A phone has the buttons */
	private readonly keys = create(styles.keys, this.bar, 'small');
	private readonly warning = create(styles.warning, this.root);
	private readonly told = create(styles.told, this.root);
	private readonly count = create(styles.count, this.root);
	private readonly flags = (['start', 'finish', 'back'] as const).map(name => ({name, element: create(styles.flag, this.root)}));
	private readonly card = create(styles.card, document.body);
	private toldFor: number = 0;
	private said: string | null = null;

	public constructor(private readonly on: {again: () => void; other: () => void; home: () => void}) {
		this.root.dataset.run = '';
		this.keys.textContent = 'R 重來　G 換路線';
		this.warning.setAttribute('role', 'status');
		this.told.setAttribute('role', 'status');
		this.card.dataset.runResult = '';
		this.card.hidden = true;

		for (const element of [this.bar, this.warning, this.told, this.count, ...this.flags.map(flag => flag.element)]) {
			element.hidden = true;
		}
	}

	/** What is being waited for, until the next one */
	public say(text: string | null): void {
		this.said = text;
	}

	/** For a moment, in the middle */
	public tell(text: string, isBad: boolean): void {
		write(this.told, text);
		this.told.toggleAttribute('data-bad', isBad);
		this.toldFor = ToldFor;
		// from the start again, also for the same words
		this.told.style.animation = 'none';
		this.told.getBoundingClientRect();
		this.told.style.animation = '';
	}

	public show({count, score, seconds, left, warning, start, finish, back}: View): void {
		this.bar.hidden = score === null;

		if (score !== null) {
			write(this.score, `${score} 分`);
			write(this.time, toClock(seconds));
			write(this.left, `還有 ${left}`);
		}

		write(this.warning, this.said ?? warning);
		write(this.count, count === null ? null : String(count));

		for (const {name, element} of this.flags) {
			const at = {start, finish, back}[name];
			const isSeen = Boolean(at && at.x > 0 && at.x < window.innerWidth && at.y > 0 && at.y < window.innerHeight);

			write(element, isSeen ? name === 'start' ? '起點' : `${name === 'finish' ? '終點' : '從這裡繼續'} ${toWay(at.away)}` : null);

			if (isSeen) {
				// never over the speed and the marks at the top
				element.style.transform = `translate(${at.x.toFixed(0)}px, ${Math.max(FlagTop, at.y).toFixed(0)}px) translate(-50%, -100%)`;
			}
		}
	}

	public update(seconds: number): void {
		this.toldFor -= seconds;

		if (this.toldFor <= 0) {
			write(this.told, null);
		}
	}

	private open(title: string, ...parts: HTMLElement[]): void {
		const box = document.createElement('div');
		const buttons = document.createElement('div');

		document.exitPointerLock?.();
		box.className = styles.box;
		buttons.className = styles.buttons;
		create('', box, 'h2').textContent = title;
		box.append(...parts, buttons);

		for (const [name, text] of [['again', '再來一次'], ['other', '換路線'], ['home', '回首頁']] as const) {
			const button = create(name === 'again' ? styles.pick : '', buttons, 'button');
			button.textContent = text;
			button.dataset.run = name;
			button.addEventListener('click', () => this.on[name]());
		}

		this.card.replaceChildren(box);
		this.card.hidden = false;
		this.said = null;
	}

	/** Why it does not begin */
	public showProblem(why: string): void {
		const text = document.createElement('p');

		text.textContent = why;
		this.open('沒有出發', text);
	}

	public showResult({result, level, best, isBest, name}: Shown): void {
		const table = document.createElement('dl');
		const add = (title: string, value: string, note: string = ''): void => {
			create('', table, 'dt').textContent = title;
			create('', table, 'dd').textContent = value;
			create(styles.cost, table, 'dd').textContent = note;
		};
		const score = document.createElement('div');

		score.className = styles.total;
		score.textContent = result.isDone ? String(result.score) : result.why;
		score.toggleAttribute('data-void', !result.isDone);

		if (result.isDone) {
			create('', score, 'small').textContent = ` ／ ${RunRules.full} 分`;
		}

		add('時間', toClock(result.seconds));

		for (const {name: fault, times, seconds, points} of result.faults) {
			const long = fault === 'line' && seconds >= 1 ? `，在對向 ${Math.floor(seconds)} 秒` : '';
			add(FaultNames[fault as Fault], `${times} 次${long}`, points > 0 ? `−${points}` : '0');
		}

		add('最快', `${Math.round(result.top * 3.6)} km/h`);
		add('過彎輔助', HelpNames[level]);

		const line = document.createElement('p');

		line.textContent = !result.isDone ? '這次不算成績' : isBest ? best ? `新的最佳（原本 ${best.score} 分 ${toClock(best.seconds)}）` : '第一次完成，記下來了' :
			`最佳 ${best.score} 分 ${toClock(best.seconds)}`;
		line.toggleAttribute('data-best', isBest);
		this.open(result.isDone ? `${name}　${toWay(result.length)}` : '沒有完成', score, table, line);
	}

	public closeResult(): void {
		this.card.hidden = true;
		this.card.replaceChildren();
	}
}
