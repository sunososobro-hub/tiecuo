// What the game was doing when the graphics card was taken away (#786). A phone gives no reason but a word or two, and after the page has
// loaded again nothing is left: the player copies this from the page that says so, or later from ?debug. Kept in this browser only.
// 自己寫 遺失紀錄：partmoor 的 timing 和 lib/perf 記快慢，不記用了多少記憶體

/** What three.js counts itself: what was asked for, not what the browser really takes. Megabytes */
export interface Memory {
	textures: number;
	textureMB: number;
	geometries: number;
	geometryMB: number;
}

interface Shader {
	name: string;
	/** Second of the game */
	at: number;
}

import type {Report} from "~/lib/report/reportFields";
import {getCard} from "~/lib/perf/perfRecord";
import {CrashTrail, Ending, Gone} from "~/app/crashTrail";

export interface Loss {
	at: number;
	/** One line, short enough for the page itself */
	short: string;
	text: string;
	/** For a report (#826); older kept ones have none */
	facts?: Report;
}

const Key = 'tiecuo-lost';
/** A page that went while it was behind another tab, where that need not have been a crash: does not take the place of one that was */
const BehindKey = 'tiecuo-lost-behind';
const Endings: Record<Ending, string> = {
	crash: '分頁沒有正常關閉', discard: '瀏覽器收掉了背景分頁（不是崩潰）', unknown: '背景分頁不見了（崩潰或被收掉，分不出來）'
};
const MB = 1048576;
/** Seconds between two rows of memory, and how many are kept: a minute */
const RowEvery = 5;
const MostRows = 12;
const MostShaders = 6;
const MostErrors = 3;
const ReasonLength = 200;

/** three.js gives {api, message, reason}; anything else that is thrown has a message or is one */
export function describeReason(reason: unknown): string {
	const {api, message, reason: word} = (reason ?? {}) as {api?: string; message?: string; reason?: string};
	const text = String(message ?? reason);

	return (api ? `${api}${word ? ` ${word}` : ''}：${text}` : text).slice(0, ReasonLength);
}

export function readMemory(renderer: any): Memory | null {
	const memory = renderer?.info?.memory;

	if (!memory) {
		return null;
	}

	const {textures = 0, texturesSize = 0, geometries = 0, attributesSize = 0, indexAttributesSize = 0} = memory;

	return {textures, textureMB: texturesSize / MB, geometries, geometryMB: (attributesSize + indexAttributesSize) / MB};
}

const say = ({textures, textureMB, geometries, geometryMB}: Memory): string =>
	`貼圖 ${textures} 張 ${Math.round(textureMB)} MB、幾何 ${geometries} 個 ${Math.round(geometryMB)} MB`;

export class LossRecord {
	private renderer: any = null;
	/** Read while it is there: a card that has been taken away does not say its name */
	private card: string = '';
	private seconds: number = 0;
	private rowAt: number = 0;
	private readonly rows: {at: number; memory: Memory}[] = [];
	private most: number = -1;
	private peak: {at: number; memory: Memory} = null;
	private readonly shaders: Shader[] = [];
	private readonly errors: Shader[] = [];
	private getState: () => string[] = () => [];
	private getReport: () => string = () => '';
	private getFacts: () => Report = (): Report => ({});
	private made: Loss = null;
	private readonly trail: CrashTrail = new CrashTrail();
	/** The page before did not close properly: goes with the next problem report */
	private before: string = '';

	/**
	 * @param getState what is being played and how it is drawn, a few words each
	 * @param getReport the long record of how fast it was
	 * @param getFacts the same and more in the fields of a problem report
	 */
	public describe(getState: () => string[], getReport: () => string, getFacts: () => Report = (): Report => ({})): void {
		this.getState = getState;
		this.getReport = getReport;
		this.getFacts = getFacts;
	}

	/** First thing: from here on a page that dies leaves a note, with or without a renderer (#1249) */
	public begin(): void {
		this.trail.start(tabs => this.note(tabs), notes => this.keepGone(notes));
	}

	/** Once the renderer is there. Only looks on: which shaders came last is the best trace a crash of the driver leaves */
	public watch(renderer: any): void {
		this.renderer = renderer;
		this.card = getCard(renderer);
		this.begin();
		this.trail.beat();
		const {backend} = renderer;
		const create = backend?.createRenderPipeline;

		if (typeof create !== 'function') {
			return;
		}

		backend.createRenderPipeline = (renderObject: any, ...more: unknown[]): unknown => {
			const {object, material} = renderObject ?? {};
			// most parts of a thing have no name of their own
			const owner = object?.name || object?.parent?.name || object?.type;
			LossRecord.push(this.shaders, {name: [owner, material?.name || material?.type].filter(Boolean).join(' '), at: this.seconds}, MostShaders);

			return create.call(backend, renderObject, ...more);
		};
	}

	/** What the page is doing, should it die before it can say anything (#1249) */
	private note(tabs: number): {short: string; text: string} {
		const memory = readMemory(this.renderer);
		const heap = (globalThis.performance as any)?.memory;
		const mb = (bytes: number): number => Math.round(bytes / MB);
		const state = LossRecord.ask(this.getState, []);
		const parts = [
			this.renderer ? `第 ${Math.round(this.seconds)} 秒` : `畫面還沒好，開頁 ${Math.round(performance.now() / 1000)} 秒`, ...state, `分頁 ${tabs}`, memory && say(memory),
			heap && `JS ${mb(heap.usedJSHeapSize)}/${mb(heap.jsHeapSizeLimit)} MB`
		].filter(Boolean);

		return {short: parts.join('｜'), text: [
			parts.join('｜'),
			`最高：${this.peak ? `第 ${Math.round(this.peak.at)} 秒 ${say(this.peak.memory)}` : '不知道'}`,
			`最後編的著色器：${this.shaders.map(({name, at}) => `第 ${Math.round(at)} 秒 ${name}`).join('、') || '沒有'}`,
			`之前的繪圖錯誤：${this.errors.map(({name}) => name).join('、') || '沒有'}`
		].join('\n')};
	}

	private keepGone(notes: Gone[]): void {
		const [first] = notes;
		const tell = ({ending, visible, short}: Gone): string => `上次${Endings[ending]}：${visible ? '在前面' : '在背景'}｜${short}`;

		this.before = tell(first);

		try {
			localStorage.setItem(first.ending === 'crash' ? Key : BehindKey, JSON.stringify({at: first.at, short: this.before, text: [
				`=== ${Endings[first.ending]}的紀錄 ===`,
				...notes.flatMap(note => [tell(note), `最後記到：${new Date(note.at).toISOString()}`, note.text])
			].join('\n')}));
		} catch (e) {
			// full or not allowed
		}
	}

	private static push<T>(list: T[], one: T, most: number): void {
		list.push(one);

		if (list.length > most) {
			list.shift();
		}
	}

	/** An error the card told of before: often the cause of what comes after */
	public noteError(error: unknown): void {
		const name = describeReason(error);

		// the same one in every frame counts once
		if (!this.errors.some(one => one.name === name)) {
			LossRecord.push(this.errors, {name, at: this.seconds}, MostErrors);
		}
	}

	/** Once in every frame of the game. `seconds` since it began */
	public play(seconds: number): void {
		this.seconds = seconds;

		const total: number = this.renderer?.info?.memory?.total;

		if (total === undefined) {
			return;
		}

		if (total > this.most) {
			this.most = total;
			this.peak = {at: seconds, memory: readMemory(this.renderer)};
		}

		if (this.rows.length === 0 || seconds - this.rowAt >= RowEvery) {
			this.rowAt = seconds;
			LossRecord.push(this.rows, {at: seconds, memory: readMemory(this.renderer)}, MostRows);
		}
	}

	/** The record as it is now, for a problem report. @param why what has just gone wrong, if anything has */
	public facts(why?: string): Report {
		const known = LossRecord.ask(this.getFacts, {});
		const errors = [why, this.before, ...this.errors.map(one => one.name), ...known.errors ?? []].filter(Boolean);

		return {
			...known,
			gpu: known.gpu || this.card || undefined,
			second: this.seconds,
			memory: readMemory(this.renderer) ?? undefined,
			peak: this.peak ? {...this.peak.memory, second: this.peak.at} : undefined,
			rows: this.rows.map(({at, memory}) => [at, memory.textures, memory.textureMB, memory.geometries, memory.geometryMB]),
			errors
		};
	}

	/** It happened. The first call counts: what follows is a consequence */
	public close(reason: unknown): Loss {
		if (this.made) {
			return this.made;
		}

		// written down here: the note of a living page is not needed any more
		this.trail.end();

		const why = describeReason(reason);
		const memory = readMemory(this.renderer);
		const second = (at: number): string => `第 ${Math.round(at)} 秒`;
		const list = (some: Shader[]): string => some.map(({name, at}) => `${second(at)} ${name}`).join('、') || '沒有';
		const state = LossRecord.ask(this.getState, []);
		const short = [second(this.seconds), ...state, memory && say(memory), why].filter(Boolean).join('｜');

		this.made = {at: Date.now(), short, facts: this.facts(why), text: [
			'=== 畫面斷掉的紀錄 ===',
			`時間：${new Date().toISOString()}`,
			`原因：${why}`,
			`當下：${[second(this.seconds), ...state, document.visibilityState === 'visible' ? '頁面在前面' : '頁面在背景'].join('｜')}`,
			`用量（程式要了多少，不是手機實際上限）：${memory ? say(memory) : '不知道'}`,
			`最高：${this.peak ? `${second(this.peak.at)} ${say(this.peak.memory)}` : '不知道'}`,
			`最後編的著色器：${list(this.shaders)}`,
			`之前的繪圖錯誤：${list(this.errors)}`,
			'每 5 秒的用量：',
			...this.rows.map(row => `${second(row.at)} ${say(row.memory)}`),
			'',
			LossRecord.ask(this.getReport, '')
		].join('\n')};

		try {
			localStorage.setItem(Key, JSON.stringify(this.made));
		} catch (e) {
			// full or not allowed: it is still on the page
		}

		return this.made;
	}

	/** What cannot be told must not hide the rest */
	private static ask<T>(get: () => T, otherwise: T): T {
		try {
			return get();
		} catch (e) {
			return otherwise;
		}
	}
}

/** The last one of this browser, whenever it was. `isBehind`: of a page behind another tab that may have been no crash */
export function readLoss(storage: Pick<Storage, 'getItem'>, isBehind: boolean = false): Loss | null {
	try {
		const value = JSON.parse(storage.getItem(isBehind ? BehindKey : Key));

		return typeof value?.text === 'string' && typeof value.short === 'string' && Number.isFinite(value.at) ? value : null;
	} catch (e) {
		return null;
	}
}

export default new LossRecord();
