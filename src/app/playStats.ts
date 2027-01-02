// What the game tells the anonymous counts (#839). It imports nothing: anything may call it, tests too,
// and nothing happens until `attach` has handed it partmoor's counter (partmoorBootstrap.ts)

/** The places a visit goes through; functions/api/ev.js accepts these names and no others */
export const Steps = ['load', 'home', 'press', 'in', 'bite', 'end', 'broken', 'again', 'mopup'] as const;
export type Step = typeof Steps[number];

/**
 * What getting in waits for (#874), each told once as ms since the page was opened: the engine's code, the pictures,
 * the people's models, the engine ready with its first shaders, then standing in the street and the houses around built
 */
export const Parts = ['engine', 'textures', 'models', 'shaders', 'stand', 'street'] as const;
export type Part = typeof Parts[number];

/**
 * The buttons that are counted (#909): how many visits pressed each. functions/api/ev.js accepts these names and no
 * others. A button says which it is with `data-stat`; what is wired by hand (a key, a finger held down) calls `pressed`.
 * Only the name goes out. docs/stats.md says what each one is
 */
export const Buttons = [
	'home-infect', 'home-resume', 'home-race', 'home-freeway', 'home-relax', 'home-board', 'home-settings', 'home-survival', 'home-market',
	'choose-ok', 'choose-reroll', 'choose-back', 'continue-game', 'continue-back', 'trial-yes', 'trial-cancel',
	'survival-resume', 'survival-restart', 'survival-cancel', 'replace-yes', 'replace-cancel', 'board-close',
	'nav-menu', 'nav-records', 'nav-unpause', 'nav-home', 'nav-settings', 'nav-about', 'nav-fullscreen', 'fullscreen',
	'frame-meter', 'copy-perf', 'perf-box-close', 'goto-go', 'goto-place', 'here-copy', 'here-street-view', 'here-link',
	'menu-resume', 'menu-more', 'menu-github', 'menu-support',
	'panel-close', 'about-update', 'search-open', 'search-result', 'search-clear',
	'setting-quality', 'setting-smooth', 'setting-mist', 'setting-sceneryHour', 'setting-shadows', 'setting-taa', 'setting-dof', 'setting-dofMode',
	'setting-bloom', 'setting-ssr', 'setting-ssao', 'setting-bodycam',
	'setting-radio', 'setting-fire', 'setting-turn', 'setting-ride-help', 'settings-reset',
	'entry-zombie', 'entry-guess', 'guess-start', 'guess-board', 'guess-back',
	'flight-mode', 'flight-up', 'flight-down', 'crouch', 'view', 'help-fold', 'minimap', 'map-big', 'map-close', 'map-zoom', 'map-home', 'map-google', 'dash-fold', 'mute',
	'shot-report', 'report-send', 'report-copy', 'loss-copy', 'stop-action', 'light-off',
	'island-close', 'island-restart', 'board-name', 'board-skip', 'board-copy', 'infect-again', 'infect-home', 'coach-skip',
	'tutorial-skip', 'story-status', 'story-ammo', 'story-struggle', 'story-again',
	'act-fire', 'act-K', 'act-R', 'act-E', 'act-J', 'act-G', 'act-U', 'act-T', 'act-P', 'act-Y', 'act-B',
	'act-X', 'act-O', 'act-H', 'act-Z', 'act-I', 'act-L', 'act-N', 'act-Q', 'act-Space', 'act-Rise', 'act-Dive',
	'phone-view', 'phone-more', 'phone-gas', 'phone-brake',
	'photo-open', 'photo-shot', 'photo-share', 'photo-save', 'selfie-open', 'selfie-shot', 'selfie-share',
	// not buttons: how the phone was held on the home page, and whether that visit pressed start (#928)
	'home-portrait', 'home-landscape', 'press-portrait', 'press-landscape',
	// not buttons: which game a visit got into, got its first bite in, and played a minute of (#968)
	'in-infect', 'in-survival', 'in-duel', 'bite-infect', 'minute-infect', 'minute-survival', 'minute-duel',
	// not buttons: how far a visit of 當殭屍 got before its first bite (#1295)
	'first-coach', 'first-nocoach', 'first-walk', 'first-near', 'first-miss', 'first-refill'
] as const;
export type Button = typeof Buttons[number];

export interface Counter {
	event(name: string, label?: string, value?: number): void;
	playing(on: boolean): void;
	flush(): void;
}

/** Nobody has touched anything for this long: not playing */
export const IdleMs = 30000;

/** Why the picture went: it never started, it failed so often that the page asks first, or the graphics card was taken away */
export type Why = 'start' | 'repeat' | 'lost';

/** Seconds of play that are left out before the frames are counted (everything is still being built), and that are counted */
const FpsAfter = 5;
const FpsDuring = 15;

let counter: Counter = null;
const reached: Set<Step> = new Set();
let current: Step = null;
let isGone: boolean = false;
let played: number = 0;
let frames: number = 0;
let counted: number = 0;
let warmFrames: number = 0;
let warmed: number = 0;
/** The longest part reading told so far, seconds */
let toldPart = 0;
let toldWarm = 0;
let homeAt = 0;
let homeHeld: 'portrait' | 'landscape' = null;
let isStayTold = false;
const told: Set<string> = new Set();
const partsTold: Set<Part> = new Set();

export function attach(to: Counter): void {
	counter = to;

	if (typeof document !== 'undefined') {
		document.addEventListener('visibilitychange', () => document.hidden ? leave() : isGone = false);
		window.addEventListener('pagehide', leave);
		document.addEventListener('visibilitychange', () => document.hidden && leaveEarly());
		window.addEventListener('pagehide', leaveEarly);
		// before the button's own handler: that one may stop the event or reload the page
		window.addEventListener('click', event => {
			const name = (event.target as Element)?.closest?.('[data-stat]')?.getAttribute('data-stat');

			if (name) {
				pressed(name);
			}
		}, true);
	}
}

/** A button or its key. Told once a visit, so a day's count is the visits that pressed it; sent with whatever goes next */
export function pressed(name: string): void {
	if (!counter || told.has(name)) {
		return;
	}

	told.add(name);
	counter.event('btn', name);
}

/** Gone while waiting, for the game to load or for the street to be built (#872): without this nobody knows how long they waited */
export function leave(): void {
	if (!counter || isGone || (current !== 'load' && current !== 'press')) {
		return;
	}

	isGone = true;
	counter.event('gone', current, Math.round(performance.now()));
	counter.flush();
}

/**
 * How a phone is held, by the page itself: innerWidth and matchMedia tell the turned picture (#607), the root element
 * does not. Null on a computer
 */
function held(): typeof homeHeld {
	if (typeof document === 'undefined' || !window.matchMedia('(pointer: coarse)').matches) {
		return null;
	}

	const {clientWidth, clientHeight} = document.documentElement;

	return clientHeight > clientWidth ? 'portrait' : 'landscape';
}

/** 當殭屍, 打殭屍 and 雙人 */
export type Played = 'infect' | 'survival' | 'duel';

let mode: Played = null;
let playedSeconds = 0;

/** Said before `step('in')` (#968): the funnel of one game must not count the visits of another */
export function setMode(played: Played): void {
	mode = played;
}

/** Once a second that counts as playing */
function countMinute(): void {
	if (mode && ++playedSeconds === 60) {
		pressed(`minute-${mode}`);
	}
}

/** Has this visit been to that step */
export function hasReached(name: Step): boolean {
	return reached.has(name);
}

/** Once a page each; sent at once, a phone may close the page without a word */
export function step(name: Step): void {
	// even when nothing counts: the loading notice must not cover a game that is running (#967)
	isPast ||= name !== 'load';

	if (!counter || reached.has(name)) {
		return;
	}

	reached.add(name);
	current = name;

	if (name === 'home') {
		homeAt = performance.now();
		homeHeld = held();
	}

	// counted as at the home page both times, so that one can be taken from the other; a restart never shows that page
	if ((name === 'home' || name === 'press') && homeHeld) {
		pressed(`${name}-${homeHeld}`);
	}

	// a bite of 雙人 is another game's: only 當殭屍 has this step of the funnel
	if (mode && (name === 'in' || (name === 'bite' && mode === 'infect'))) {
		pressed(`${name}-${mode}`);
	}

	counter.event('step', name, Math.round(performance.now()));

	if (name === 'in') {
		tellRecovered();
	}

	counter.flush();
}

/**
 * A length of time, ms, under a name of `Steps`: sent with them, so that the server's route stays as it is. Being short,
 * it never counts as the step a visit was left at
 */
export function measure(name: Step, ms: number): void {
	counter?.event('step', name, Math.round(ms));
}

/** A part of the wait is over: not a step, so that it is never the place a visit was left at; goes with whatever is sent next */
export function part(name: Part): void {
	if (!counter || partsTold.has(name)) {
		return;
	}

	partsTold.add(name);
	counter.event('part', name, Math.round(performance.now()));
}

/** The picture is gone; only the first reason counts, the next is a consequence of it */
export function broken(why: Why): void {
	if (counter && !reached.has('broken')) {
		counter.event('broke', why);
	}

	step('broken');
}

/** What draws, known once the graphics card has answered */
let drawsWith: 'webgpu' | 'webgl' | 'none' = 'none';
/** Kept for the tab over a reload, to tell whether the next try got into the game (#786) */
const FailKey = 'tiecuo-failed';

export function setDrawsWith(gpu: 'webgpu' | 'webgl'): void {
	drawsWith = gpu;
}

/** A few words of an error, the same for the same trouble: a code if there is one, no addresses and no numbers */
export function shortReason(error: unknown): string {
	const text = String((error as any)?.message ?? error);
	const code = /VK_ERROR_[A-Z_]+|DXGI_ERROR_[A-Z_]+/.exec(text)?.[0];

	return code ?? (text.replace(/[a-z]+:\/\/\S+/gi, '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 30) || '?');
}

/** The browser that another app opens inside itself */
export const isAppBrowser = (userAgent: string): boolean => /Line\/|FBAN|FBAV|Instagram|Barcelona|MicroMessenger|; wv\)/.test(userAgent);

/** Why the picture is about to stop (#786): which kind, what drew, whose browser and why, in one label. It goes out with the `step('broken')` that follows */
export function failed(kind: 'start' | 'lost', hidden: boolean, error: unknown): void {
	if (!counter || reached.has('broken')) {
		return;
	}

	const when = kind === 'start' ? 'start' : hidden ? 'lost-away' : reached.has('in') ? 'lost-play' : 'lost-load';
	const where = typeof navigator !== 'undefined' && isAppBrowser(navigator.userAgent) ? 'app' : 'web';

	counter.event('fail', `${when} ${drawsWith} ${where} ${shortReason(error)}`.slice(0, 60));

	try {
		sessionStorage.setItem(FailKey, when);
	} catch (e) {
		// not allowed: then nobody knows about the next try
	}
}

/**
 * No home page long after the page started (#967): where it was waiting, under `fail`, sent at once since the page is
 * likely to be closed. False when there is nothing to wait for any more
 */
export function stalled(stage: 'parts' | 'app' | 'page'): boolean {
	if (isPastLoading()) {
		return false;
	}

	const where = typeof navigator !== 'undefined' && isAppBrowser(navigator.userAgent) ? 'app' : 'web';

	counter?.event('fail', `stall ${stage} ${where}`);
	counter?.flush();

	return true;
}

/** Past the loading: the home page, the game or a notice of its own is showing */
export function isPastLoading(): boolean {
	return isPast;
}

let isPast = false;

/** A link that goes straight to the map: no home page is coming, so there is nothing to wait for */
export function expectNoHome(): void {
	isPast = true;
}

/** In the game after a failure in this tab: the next try worked */
function tellRecovered(): void {
	try {
		const before = sessionStorage.getItem(FailKey);

		if (before) {
			sessionStorage.removeItem(FailKey);
			counter.event('recovered', before);
		}
	} catch (e) {
		// not allowed
	}
}

/** The commit this page was built from, so that the frame rate can be told apart by version (#902); empty outside a build */
const version = (): string => typeof COMMIT_SHA === 'string' ? COMMIT_SHA.slice(0, 7) : '';

/**
 * Left or put away before the frames were fully counted (#902): what there is so far, with the whole seconds it covers, under
 * names of its own, so that it is never taken for a full reading. `fps_part` is counted like `fps`; `fps_warm` is for who
 * left before that counting had a second to go on, and is the average of the seconds that are otherwise left out.
 * Told again only when it covers more
 */
export function leaveEarly(): void {
	if (!counter || counted >= FpsDuring) {
		return;
	}

	const part = Math.floor(counted);
	const warm = Math.floor(warmed);

	if (part >= 1) {
		if (part <= toldPart) {
			return;
		}

		toldPart = part;
		counter.event('fps_part', `${part} ${version()}`, Math.round(frames / counted));
	} else {
		if (warm < 1 || warm <= toldWarm) {
			return;
		}

		toldWarm = warm;
		counter.event('fps_warm', `${warm} ${version()}`, Math.round(warmFrames / warmed));
	}

	counter.flush();
}

/** Once in every frame of the game. How smooth it was goes out once, with whatever is sent next: no request of its own */
export function frame(seconds: number): void {
	// a page that comes back from behind has one very long frame
	if (!counter || counted >= FpsDuring || !(seconds > 0 && seconds < 5)) {
		return;
	}

	played += seconds;

	if (played <= FpsAfter) {
		warmFrames++;
		warmed += seconds;
		return;
	}

	frames++;
	counted += seconds;

	if (counted >= FpsDuring) {
		counter.event('fps', version(), Math.round(frames / counted));
	}
}

/** How long, in ranges: the counts keep only a sum for a name, an average would hide who left at once */
export function stayRange(ms: number): string {
	const found = ([[3, '0-3s'], [10, '3-10s'], [30, '10-30s'], [60, '30-60s'], [180, '1-3m']] as const)
		.find(([seconds]) => ms < seconds * 1000);

	return found ? found[1] : '3m+';
}

/** The home page was left or put away with nothing started: how long it was up, told once a page (#871) */
export function leaveHome(): void {
	if (!counter || isStayTold || !reached.has('home') || reached.has('press')) {
		return;
	}

	isStayTold = true;
	const ms = Math.round(performance.now() - homeAt);
	counter.event('stay', stayRange(ms), ms);
	counter.flush();
}

export function watchHomeStay(): void {
	window.addEventListener('pagehide', leaveHome);
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) {
			leaveHome();
		}
	});
}

/** `isOn` says whether the game is going on in front of the player: only that time is play time */
export function watchPlaying(isOn: () => boolean): void {
	let touched = -Infinity;
	const touch = (): void => {
		touched = performance.now();
	};

	for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove']) {
		window.addEventListener(type, touch, {capture: true, passive: true});
	}

	setInterval(() => {
		const isPlaying = reached.has('in') && !reached.has('broken') && performance.now() - touched < IdleMs && isOn();

		counter?.playing(isPlaying);

		if (isPlaying && !document.hidden) {
			countMinute();
		}
	}, 1000);
}

/** The addresses players come to */
const PublicHosts = ['tiecuo.pages.dev', 'tin.jovenven.com'];

/** Programs that open pages and run them, by the name they give themselves (#1579). Whole names: a phone brand may end in `bot` */
const Crawlers = /googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|bingbot|bingpreview|adidxbot|applebot|duckduckbot|yandexbot|baiduspider|bytespider|petalbot|semrushbot|ahrefsbot|gptbot|claudebot|facebookexternalhit|meta-externalagent|twitterbot|linkedinbot|yahoo! slurp|chrome-lighthouse|headlesschrome|phantomjs|ptst\//i;

/** Only the public site counts as players: not a local or preview build, a driven browser, a crawler or `?debug`. The name is only looked at, never sent */
export function isTestTraffic(hostname: string, search: string, isDriven: boolean, userAgent = ''): boolean {
	return !PublicHosts.includes(hostname) || isDriven || Crawlers.test(userAgent) || new URLSearchParams(search).has('debug');
}
