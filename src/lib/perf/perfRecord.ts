import LongFrames, {sayLongFrame} from "./longFrames";
// Finds out why a game stutters on somebody else's phone: counts every frame, keeps the slowest ones with what the game was
// doing then, says where the time goes, and turns it into a text to paste. Knows nothing of this game, and sends nothing.
// 自己寫 timing：partmoor 的 `timing` 沒有分情境、超過 0.25 秒的停頓、顯卡時間、判斷，還會丟掉超過 1 秒的停頓；這次排程拿不到
// partmoor 倉庫，之後搬回去接替它（介面照它的：frame、part、stats、text、reset、renderer）

/** Milliseconds: a longer frame is a hitch, and one that everybody notices */
export const Hitch = 50;
export const LongHitch = 250;

const RowSeconds = 5;
const KeptSeconds = 600;
const WorstKept = 10;
/** Longer than this was a computer asleep, not a slow game */
const Asleep = 60000;
/** Under these there is nothing to look for */
const SmoothFrame = 1000 / 55;
const FewLongHitches = 0.5;
const Mostly = 0.6;
/** So close to its own limit a game does what it should */
const AtLimit = 0.93;

export interface PerfOptions {
	title: string;
	/** What is going on, one word for each kind of thing: ['walking', 'night']. Asked in every frame, so it has to be quick */
	states?: () => string[];
	/** The names of these kinds, for the headings */
	stateNames?: string[];
	/** More lines for the top: version, picture quality */
	extra?: () => string[];
	/** Frames a second the game does not go beyond on purpose, null without such a limit. A function where it changes; asked in every frame */
	limit?: number | null | (() => number | null);
	/** What else there is to say about it */
	limitNote?: () => string;
	now?: () => number;
}

interface Sum {
	frames: number;
	ms: number;
	longest: number;
	hitches: number;
	longHitches: number;
	/** By part, as `names` has them; milliseconds */
	parts: number[];
	calls: number;
	triangles: number;
	gpuMs: number;
	gpuCount: number;
	events: number[];
	shaders: number;
}

interface HitchFrame {
	/** When it began, in the clock of the frames */
	began: number;
	at: number;
	ms: number;
	states: string;
	parts: number[];
	events: number[];
	shaders: number;
	textures: number;
}

export interface PerfStats {
	frames: number;
	fps: number;
	longest: number;
	hitches: number;
	longHitches: number;
	/** Milliseconds per frame, by name */
	parts: Record<string, number>;
	/** All parts together */
	code: number;
	/** Null where the browser does not tell */
	gpu: number | null;
	calls: number;
	triangles: number;
}

const createSum = (): Sum => ({
	frames: 0, ms: 0, longest: 0, hitches: 0, longHitches: 0, parts: [], calls: 0, triangles: 0, gpuMs: 0, gpuCount: 0, events: [], shaders: 0
});

const addAll = (to: number[], from: number[]): void => {
	for (let i = 0; i < from.length; i++) {
		to[i] = (to[i] || 0) + (from[i] || 0);
	}
};

function addSum(to: Sum, from: Sum): void {
	to.frames += from.frames;
	to.ms += from.ms;
	to.longest = Math.max(to.longest, from.longest);
	to.hitches += from.hitches;
	to.longHitches += from.longHitches;
	to.calls += from.calls;
	to.triangles += from.triangles;
	to.gpuMs += from.gpuMs;
	to.gpuCount += from.gpuCount;
	to.shaders += from.shaders;
	addAll(to.parts, from.parts);
	addAll(to.events, from.events);
}

const total = (numbers: number[]): number => numbers.reduce((sum, value) => sum + (value || 0), 0);
const one = (value: number): string => value.toFixed(1);
/** Under ten a whole frame is a lot */
const sayRate = (fps: number): string => fps < 10 ? one(fps) : String(Math.round(fps));

export default class PerfRecord {
	/** A three.js renderer, for draw calls, triangles, and shaders and pictures made in the middle of the game */
	public renderer: any = null;
	private readonly now: () => number;
	private readonly names: string[] = [];
	private readonly eventNames: string[] = [];
	/** Milliseconds of the parts inside the one that is running; null outside of all */
	private inner: number = null;
	private last: number = null;
	private begun: number = null;
	private second: number = -1;
	private total: Sum;
	/** Frames there would be if the limit had always been reached */
	private allowed: number = 0;
	private seconds: {at: number; sum: Sum; states: string}[];
	private byState: Map<string, Sum>[];
	private hitches: HitchFrame[];
	/** Of the frame that is going on */
	private parts: number[] = [];
	private events: number[] = [];
	private states: string[] = [];
	private shaders: number = 0;
	private textures: number = 0;
	private gpuMs: number = 0;
	private gpuCount: number = 0;
	/** Milliseconds of the graphics card by what it draws, over the frames that were measured */
	private gpuParts: Map<string, number> = new Map();
	private ownMs: number = 0;
	private ownFrames: number = 0;
	private readonly longFrames = new LongFrames();

	public constructor(private readonly options: PerfOptions) {
		this.now = options.now ?? ((): number => performance.now());
		this.reset();
	}

	public reset(): void {
		this.last = this.begun = null;
		this.second = -1;
		this.total = createSum();
		this.allowed = 0;
		this.seconds = [];
		this.byState = [];
		this.hitches = [];
		this.gpuParts.clear();
		this.ownMs = this.ownFrames = 0;
	}

	/** First thing in every frame, with the browser's timestamp; null while the game is paused or its tab hidden */
	public frame(time: number | null): void {
		const started = this.now();

		if (time === null) {
			this.last = null;
			this.parts.length = this.events.length = 0;

			return;
		}

		this.begun ??= time;

		const {shaders, textures} = this;
		const gap = this.last === null ? 0 : time - this.last;
		const info = this.renderer?.info;

		if (info) {
			this.shaders = info.programs?.length ?? info.memory.programs ?? 0;
			this.textures = info.memory.textures;
		}

		// the time since the last call belongs to the frame that began then
		if (gap > 0 && gap < Asleep) {
			this.close(gap, this.last, Math.max(0, this.shaders - shaders), Math.max(0, this.textures - textures));
		}

		this.last = time;
		this.parts.length = this.events.length = 0;
		this.states = this.options.states?.() ?? [];
		this.ownMs += this.now() - started;
		++this.ownFrames;
	}

	private close(gap: number, began: number, shaders: number, textures: number): void {
		const at = began - this.begun;
		const second = Math.floor(at / 1000);
		const {parts, events} = this;

		if (second !== this.second) {
			this.second = second;
			this.seconds.push({at: second, sum: createSum(), states: this.states.join('・')});

			while (this.seconds[0].at <= second - KeptSeconds) {
				this.seconds.shift();
			}
		}

		this.allowed += gap * (this.limit ?? 0) / 1000;
		this.count(this.total, gap, shaders);
		this.count(this.seconds[this.seconds.length - 1].sum, gap, shaders);

		this.states.forEach((state, i) => {
			const sums = this.byState[i] ??= new Map();
			let sum = sums.get(state);

			if (!sum) {
				sums.set(state, sum = createSum());
			}

			this.count(sum, gap, shaders);
		});

		this.gpuMs = this.gpuCount = 0;

		if (gap > Hitch && (this.hitches.length < WorstKept || gap > this.hitches[WorstKept - 1].ms)) {
			this.hitches.push({began, at: at / 1000, ms: gap, states: this.states.join('・'), parts: [...parts], events: [...events], shaders, textures});
			this.hitches.sort((a, b) => b.ms - a.ms);
			this.hitches.length = Math.min(this.hitches.length, WorstKept);
		}
	}

	private count(sum: Sum, gap: number, shaders: number): void {
		const render = this.renderer?.info?.render;

		++sum.frames;
		sum.ms += gap;
		sum.longest = Math.max(sum.longest, gap);
		sum.hitches += gap > Hitch ? 1 : 0;
		sum.longHitches += gap > LongHitch ? 1 : 0;
		sum.shaders += shaders;
		sum.gpuMs += this.gpuMs;
		sum.gpuCount += this.gpuCount;
		addAll(sum.parts, this.parts);
		addAll(sum.events, this.events);

		if (render) {
			sum.calls += render.drawCalls ?? render.calls;
			sum.triangles += render.triangles;
		}
	}

	/** Runs the work and counts its time under this name. A part inside another one is taken off the outer one */
	public part<T>(name: string, work: () => T): T {
		if (this.last === null) {
			return work();
		}

		const index = PerfRecord.indexOf(this.names, name);
		const outer = this.inner;
		const started = this.now();
		this.inner = 0;

		try {
			return work();
		} finally {
			const ms = this.now() - started;
			this.parts[index] = (this.parts[index] || 0) + ms - this.inner;
			this.inner = outer === null ? null : outer + ms;
		}
	}

	/** Something that happens now and then and may be what a hitch comes from: a tile was built */
	public event(name: string): void {
		const index = PerfRecord.indexOf(this.eventNames, name);
		this.events[index] = (this.events[index] || 0) + 1;
	}

	/** What the graphics card took for one frame, in milliseconds. Not every frame has to be measured */
	public gpu(ms: number): void {
		this.gpuMs += ms;
		++this.gpuCount;
	}

	/** How much of that went into one kind of picture: the shadows, the town, an effect. Call it for every one of them in a measured frame */
	public gpuPart(name: string, ms: number): void {
		this.gpuParts.set(name, (this.gpuParts.get(name) ?? 0) + ms);
	}

	private static indexOf(names: string[], name: string): number {
		const index = names.indexOf(name);

		return index < 0 ? names.push(name) - 1 : index;
	}

	/** What the counting itself takes, milliseconds per frame, without the clock around each part */
	public get ownTime(): number {
		return this.ownFrames ? this.ownMs / this.ownFrames : 0;
	}

	private get limit(): number | null {
		const {limit} = this.options;

		return (typeof limit === 'function' ? limit() : limit) ?? null;
	}

	public stats(): PerfStats {
		return this.describe(this.total);
	}

	/** Of the last seconds only */
	public recent(seconds: number): PerfStats {
		const sum = createSum();

		for (const one of this.seconds.slice(-seconds)) {
			addSum(sum, one.sum);
		}

		return this.describe(sum);
	}

	private describe(sum: Sum): PerfStats {
		const frames = sum.frames || 1;
		const parts: Record<string, number> = {};

		this.names.forEach((name, i) => {
			if (sum.parts[i]) {
				parts[name] = sum.parts[i] / frames;
			}
		});

		return {
			frames: sum.frames,
			fps: sum.ms ? 1000 * sum.frames / sum.ms : 0,
			longest: sum.longest,
			hitches: sum.hitches,
			longHitches: sum.longHitches,
			parts,
			code: total(sum.parts) / frames,
			gpu: sum.gpuCount ? sum.gpuMs / sum.gpuCount : null,
			calls: sum.calls / frames,
			triangles: sum.triangles / frames
		};
	}

	private say(sum: Sum): string {
		const {fps, longest, longHitches, hitches, code, gpu, calls, triangles} = this.describe(sum);

		return [
			`${sayRate(fps)} 幀`,
			`最慢 ${Math.round(longest)} ms`,
			`停頓 >0.25 秒 ${longHitches} 次、>50 ms ${hitches} 次`,
			`程式 ${one(code)} ms`,
			gpu !== null && `顯卡 ${one(gpu)} ms`,
			this.renderer && `繪製 ${Math.round(calls)} 次、${Math.round(triangles / 1000)}k 三角形`
		].filter(Boolean).join('｜');
	}

	private list(names: string[], values: number[], digits: number): string {
		return names.map((name, i) => ({name, value: values[i] || 0}))
			.filter(({value}) => value >= (digits ? 0.05 : 1))
			.sort((a, b) => b.value - a.value)
			.map(({name, value}) => `${name} ${value.toFixed(digits)}`).join('、');
	}

	/** One line: where the time goes. Says so when it cannot be told */
	public get verdict(): string {
		const {frames, fps, code, gpu, hitches, parts} = this.describe(this.total);

		if (!frames) {
			return '還沒有資料';
		}

		const frame = 1000 / fps;
		const minutes = this.total.ms / 60000;
		const said: string[] = [];
		const longPerMinute = this.total.longHitches / Math.max(1, minutes);

		const {limit} = this;

		if (limit && frames >= this.allowed * AtLimit) {
			said.push(`鎖在 ${limit} 幀，有做到${gpu === null ? '' : `（一幀 ${one(frame)} ms，程式 ${one(code)}、顯卡 ${one(gpu)}，其餘在休息）`}`);
		} else if (frame > SmoothFrame) {
			const [slowest] = Object.entries(parts).sort((a, b) => b[1] - a[1])[0] ?? ['?'];
			const isCard = gpu !== null && gpu > frame * Mostly;
			const isCode = code > frame * Mostly;

			said.push(isCard && (!isCode || gpu > code) ? `一直慢在顯卡（一幀 ${one(frame)} ms，顯卡佔 ${one(gpu)}）` :
				isCode ? `一直慢在程式（一幀 ${one(frame)} ms，程式佔 ${one(code)}，最多的是「${slowest}」）` :
					gpu === null ? `一幀 ${one(frame)} ms，程式只佔 ${one(code)}：多半是顯卡，但這個瀏覽器量不到` :
						`一幀 ${one(frame)} ms，程式 ${one(code)}、顯卡 ${one(gpu)} 都不滿：螢幕或瀏覽器限制了幀率，或時間花在別處`);
		} else {
			said.push('平均是順的');
		}

		// when every other frame is one, it is slow, not sudden
		if (hitches < frames / 2 && (longPerMinute >= FewLongHitches || hitches / minutes > 6)) {
			said.push(`會突然頓：${this.explainHitches()}`);
		}

		return said.join('；');
	}

	private explainHitches(): string {
		const {hitches} = this;
		const ms = hitches.reduce((sum, hitch) => sum + hitch.ms, 0);
		const parts: number[] = [];
		hitches.forEach(hitch => addAll(parts, hitch.parts));

		const code = total(parts);
		const top = this.names[parts.reduce((best, value, i) => (value || 0) > (parts[best] || 0) ? i : best, 0)];
		const withShaders = hitches.filter(hitch => hitch.shaders > 0).length;
		const withEvents = hitches.filter(hitch => total(hitch.events) > 0).length;
		const notes = [
			withShaders > 0 && `${withShaders} 次有新著色器`,
			withEvents > 0 && `${withEvents} 次有${this.eventNames.join('、')}`
		].filter(Boolean).join('、');

		return `最慢的 ${hitches.length} 次裡，` +
			(code > ms * Mostly ? `時間多半在程式的「${top}」` : `程式只佔 ${Math.round(code / ms * 100)}%，其他在顯卡、瀏覽器或這裡沒算到的程式`) +
			(notes && `；${notes}`);
	}

	public text(): string {
		const {options, total: all} = this;
		const out = [`=== ${options.title} 效能紀錄 ===`, ...describeDevice(this.renderer)];

		try {
			out.push(...options.extra?.() ?? []);
		} catch (e) {
			// the record matters more
		}

		const note = options.limitNote?.();

		out.push((this.limit ? `鎖幀：最多 ${this.limit} 幀` : '鎖幀：沒有') + (note ? `（${note}）` : ''));

		if (!all.frames) {
			return [...out, '還沒有資料，玩幾秒再複製。'].join('\n');
		}

		out.push('', `【總結】${Math.round(all.ms / 1000)} 秒：${this.say(all)}`,
			`程式每幀（ms）：${this.list(this.names, all.parts.map(ms => ms / all.frames), 1) || '-'}`,
			...(this.gpuParts.size > 0 && all.gpuCount > 0 ? [`顯卡每幀（ms）：${this.list(
				[...this.gpuParts.keys()], [...this.gpuParts.values()].map(ms => ms / all.gpuCount), 1
			) || '-'}`] : []),
			`期間新增：${[`著色器 ${all.shaders}`, ...this.eventNames.map((name, i) => `${name} ${all.events[i] || 0}`)].join('、')}`,
			`量測本身：每幀 ${this.ownTime.toFixed(3)} ms`,
			`判斷：${this.verdict}`);

		this.byState.forEach((sums, i) => {
			out.push('', `【依${options.stateNames?.[i] ?? '情境'}】`);
			sums.forEach((sum, state) => out.push(`${state}　${Math.round(sum.ms / 1000)} 秒：${this.say(sum)}`));
		});

		if (this.hitches.length) {
			out.push('', `【最慢的 ${this.hitches.length} 次停頓】第幾秒｜毫秒｜在做什麼｜程式 ms｜新著色器｜新貼圖｜其他`);
			this.hitches.forEach(({began, at, ms, states, parts, shaders, textures, events}) => {
				out.push([
					one(at), Math.round(ms), states || '-', this.list(this.names, parts, 1) || '-', shaders, textures, this.list(this.eventNames, events, 0) || '-'
				].join('｜'));

				const long = this.longFrames.during(began, began + ms);

				if (long) {
					out.push(`　瀏覽器：${sayLongFrame(long)}`);
				}
			});
		}

		out.push('', `【每 ${RowSeconds} 秒】第幾秒｜幀｜最慢 ms｜>50 ms｜程式 ms｜顯卡 ms｜繪製次數｜k 三角形｜在做什麼`, ...this.rows());

		return out.join('\n');
	}

	private rows(): string[] {
		const rows: Map<number, {sum: Sum; states: string}> = new Map();

		for (const {at, sum, states} of this.seconds) {
			const key = Math.floor(at / RowSeconds) * RowSeconds;
			const row = rows.get(key) ?? {sum: createSum(), states};
			addSum(row.sum, sum);
			row.states = states;
			rows.set(key, row);
		}

		return Array.from(rows, ([at, {sum, states}]) => {
			const {fps, longest, hitches, code, gpu, calls, triangles} = this.describe(sum);

			return [at, sayRate(fps), Math.round(longest), hitches, one(code), gpu === null ? '-' : one(gpu),
				Math.round(calls), Math.round(triangles / 1000), states || '-'].join('｜');
		});
	}
}

export function getCard(renderer: any): string {
	const adapter = renderer?.backend?.device?.adapterInfo;

	if (adapter) {
		return [adapter.vendor, adapter.architecture, adapter.description].filter(Boolean).join(' ') + '（WebGPU）';
	}

	try {
		const gl = renderer.backend?.gl ?? renderer.getContext();
		const extension = gl.getExtension('WEBGL_debug_renderer_info');

		return `${gl.getParameter(extension ? extension.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}（WebGL）`;
	} catch (e) {
		return '?';
	}
}

/** The device, never the address of the page: it may hold a place */
function describeDevice(renderer: any): string[] {
	if (typeof window === 'undefined') {
		return [];
	}

	const {userAgent, hardwareConcurrency} = navigator;
	const memory = (navigator as {deviceMemory?: number}).deviceMemory;
	const ratio = renderer?.getPixelRatio?.();

	return [
		`顯卡：${getCard(renderer)}`,
		`瀏覽器：${userAgent}`,
		`核心 ${hardwareConcurrency || '?'}｜記憶體 ${memory ? `${memory} GB` : '瀏覽器不說'}`,
		`畫面 ${window.innerWidth}x${window.innerHeight}｜像素倍率 ${window.devicePixelRatio}${ratio ? `，實際畫 ${+ratio.toFixed(2)}` : ''}`
	];
}
