// What a problem report may hold (#826). The page cuts its record down to this before sending, and the server
// (functions/api/report.js) does it again with the same code: whatever is not named here is never stored.
// No imports: the function is bundled on its own.

export const NoteLength = 200;

export interface Memory {
	textures: number;
	textureMB: number;
	geometries: number;
	geometryMB: number;
}

export interface Report {
	version?: string;
	second?: number;
	mode?: string;
	quality?: string;
	fps?: number;
	longestMs?: number;
	hitches?: number;
	longHitches?: number;
	memory?: Memory;
	peak?: Memory & {second: number};
	/** Every few seconds: [second, textures, MB, geometries, MB] */
	rows?: number[][];
	errors?: string[];
	gpu?: string;
	browser?: string;
	os?: string;
}

const Modes = ['打殭屍', '當殭屍', '飆車', '跑山計分', '療育'];
const MostErrors = 5;
const ErrorLength = 200;
const MostRows = 12;

/** Of an address only the name of the file is left, and of that no long numbers */
function fileOf(address: string): string {
	const name = address.split(/[?#]/)[0].split('/').pop() ?? '';

	return /^[\w.-]{1,40}\.[a-z0-9]{2,5}$/i.test(name) ? `<網址 ${name.replace(/\d{3,}/g, '#')}>` : '<網址>';
}

/** Free text and error messages: no addresses, mail, places or numbers that could stand for somebody */
export function scrub(value: unknown, length: number): string {
	if (typeof value !== 'string') {
		return '';
	}

	return value.slice(0, 2000)
		.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]+/g, ' ')
		.replace(/\b(?:data|blob):\S+/gi, '<網址>')
		.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>()（）]+/gi, fileOf)
		.replace(/\S+@\S+\.\S+/g, '<信箱>')
		// without a scheme: what follows the question mark
		.replace(/\?[^\s"'<>()（）]*=[^\s"'<>()（）]*/g, '')
		.replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|dev|tw|io|app)\b(?:\/[^\s"'<>()（）]*)?/gi, '<網址>')
		.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<IP>')
		.replace(/\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{0,4}\b/gi, '<IP>')
		// places: a pair of decimals, degrees, a long decimal, a map tile
		.replace(/-?\d{1,3}\.\d+\s*[,，、/ ]\s*-?\d{1,3}\.\d+/g, '#')
		.replace(/\d+(?:\.\d+)?\s*[°度]\s*(?:\d+(?:\.\d+)?\s*['′分])?/g, '#')
		.replace(/-?\d+\.\d{3,}/g, '#')
		.replace(/\b\d+\/\d+\/\d+\b/g, '#')
		// ids, keys, phone numbers
		.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '#')
		.replace(/\b(?=[a-z_-]*\d)[\w-]{16,}\b/gi, '#')
		.replace(/\d(?:[\s-]?\d){5,}/g, '#')
		.trim()
		.slice(0, length);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown, most: number = 1e6): number | undefined => (
	typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(0, Math.round(value))) : undefined
);
const matching = (value: unknown, pattern: RegExp): string | undefined => typeof value === 'string' && pattern.test(value) ? value : undefined;

function memoryOf(value: unknown): Memory | undefined {
	if (!isObject(value)) {
		return undefined;
	}

	const {textures, textureMB, geometries, geometryMB} = value;
	const memory = {textures: count(textures), textureMB: count(textureMB), geometries: count(geometries), geometryMB: count(geometryMB)};

	return Object.values(memory).every(number => number !== undefined) ? memory : undefined;
}

export function pickReport(value: unknown): Report {
	const from = isObject(value) ? value : {};
	const peak = memoryOf(from.peak);
	const errors = (Array.isArray(from.errors) ? from.errors : []).map(error => scrub(error, ErrorLength)).filter(Boolean);
	const rows = (Array.isArray(from.rows) ? from.rows : [])
		.filter(row => Array.isArray(row) && row.length === 5 && row.every(number => count(number) !== undefined))
		.slice(-MostRows)
		.map(row => (row as number[]).map(number => count(number)));

	const report: Report = {
		version: matching(from.version, /^\d{4}-\d\d-\d\d \d\d:\d\d · [0-9a-f]{7}$/),
		second: count(from.second),
		mode: Modes.includes(from.mode as string) ? from.mode as string : undefined,
		quality: scrub(from.quality, 30) || undefined,
		fps: count(from.fps, 1000),
		longestMs: count(from.longestMs),
		hitches: count(from.hitches),
		longHitches: count(from.longHitches),
		memory: memoryOf(from.memory),
		peak: peak && {...peak, second: count((from.peak as Record<string, unknown>).second) ?? 0},
		rows: rows.length ? rows : undefined,
		errors: errors.length ? Array.from(new Set(errors)).slice(0, MostErrors) : undefined,
		gpu: scrub(from.gpu, 120) || undefined,
		browser: matching(from.browser, /^(Safari|Chrome|Firefox|Edge|Samsung|其他)( \d{1,3}(\.\d{1,3})?)?$/),
		os: matching(from.os, /^(iOS|iPadOS|Android|Windows|macOS|Linux|ChromeOS|其他)( \d{1,3}(\.\d{1,3}){0,2})?$/)
	};

	return JSON.parse(JSON.stringify(report));
}

/** What the server keeps of one report; null when there is nothing in it */
export function cleanReport(value: unknown, note: unknown): {data: Report; note: string; kind: string} | null {
	const data = pickReport(value);

	if (!data.version) {
		return null;
	}

	// reports of the same trouble are counted as one: the error without its numbers, the card, the version
	const error = data.errors?.[0]?.replace(/\d+/g, 'N') ?? '沒有錯誤訊息';

	return {data, note: scrub(note, NoteLength), kind: [error.slice(0, 120), data.gpu ?? '?', data.version].join('｜')};
}

/** Browser and system with their versions, out of the long line that also names the model of the phone */
export function describeAgent(agent: string): {browser: string; os: string} {
	const first = (list: [string, RegExp][]): string => {
		for (const [name, pattern] of list) {
			const found = pattern.exec(agent);

			if (found) {
				return found[1] ? `${name} ${found[1].replace(/_/g, '.')}` : name;
			}
		}

		return '其他';
	};

	return {
		browser: first([
			['Edge', /Edg(?:e|A|iOS)?\/(\d+)/], ['Samsung', /SamsungBrowser\/(\d+)/], ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/],
			['Chrome', /(?:Chrome|CriOS)\/(\d+)/], ['Safari', /Version\/(\d+(?:\.\d+)?).*Safari/]
		]),
		os: first([
			['iOS', /iPhone OS (\d+(?:_\d+){0,2})/], ['iPadOS', /iPad.*? OS (\d+(?:_\d+){0,2})/], ['Android', /Android (\d+(?:\.\d+)?)/],
			['Windows', /Windows NT (\d+(?:\.\d+)?)/], ['ChromeOS', /CrOS/], ['macOS', /Mac OS X (\d+(?:[_.]\d+){0,2})/], ['Linux', /Linux/]
		])
	};
}
