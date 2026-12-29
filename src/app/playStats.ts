// What the game tells the anonymous counts (#839). It imports nothing: anything may call it, tests too,
// and nothing happens until `attach` has handed it partmoor's counter (partmoorBootstrap.ts)

/** The places a visit goes through; functions/api/ev.js accepts these names and no others */
export const Steps = ['load', 'home', 'press', 'in', 'bite', 'end', 'broken', 'again',
	// what came before 'broken' (#786): counted with it, never where a visit was left
	'lost-load', 'lost-play', 'lost-away', 'fail-gpu', 'fail-slow', 'fail-other'] as const;
export type Step = typeof Steps[number];

export interface Counter {
	event(name: string, label?: string, value?: number): void;
	playing(on: boolean): void;
	flush(): void;
}

/** Nobody has touched anything for this long: not playing */
export const IdleMs = 30000;

let counter: Counter = null;
const reached: Set<Step> = new Set();
let homeAt = 0;
let isStayTold = false;

export function attach(to: Counter): void {
	counter = to;
}

/** Once a page each; sent at once, a phone may close the page without a word */
export function step(name: Step): void {
	if (!counter || reached.has(name)) {
		return;
	}

	reached.add(name);

	if (name === 'home') {
		homeAt = performance.now();
	}

	counter.event('step', name, Math.round(performance.now()));
	counter.flush();
}

/** Why the picture is about to stop (#786). Not sent by itself: it goes out with the `step('broken')` that follows, which so stays the last one */
export function noteBroken(kind: Extract<Step, `lost-${string}` | `fail-${string}`>): void {
	if (!counter || reached.has(kind)) {
		return;
	}

	reached.add(kind);
	counter.event('step', kind, Math.round(performance.now()));
}

/** The graphics card was taken away: behind another page, in the game, or on the way there */
export function noteLost(hidden: boolean): void {
	noteBroken(hidden ? 'lost-away' : reached.has('in') ? 'lost-play' : 'lost-load');
}

/** The game could not go on for another reason */
export function noteFailed(error: unknown): void {
	const text = String((error as any)?.message ?? error);

	noteBroken(text === 'it does not start' ? 'fail-slow' : /webgl|webgpu|context|adapter|device/i.test(text) ? 'fail-gpu' : 'fail-other');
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

	setInterval(() => counter?.playing(reached.has('in') && !reached.has('broken') && performance.now() - touched < IdleMs && isOn()), 1000);
}

/** The addresses players come to */
const PublicHosts = ['tiecuo.pages.dev', 'tin.jovenven.com'];

/** Only the public site counts as players: not a local or preview build, a driven browser or `?debug` */
export function isTestTraffic(hostname: string, search: string, isDriven: boolean): boolean {
	return !PublicHosts.includes(hostname) || isDriven || new URLSearchParams(search).has('debug');
}
