// What the game tells the anonymous counts (#839). It imports nothing: anything may call it, tests too,
// and nothing happens until `attach` has handed it partmoor's counter (partmoorBootstrap.ts)

/** The places a visit goes through; functions/api/ev.js accepts these names and no others */
export const Steps = ['load', 'home', 'press', 'in', 'bite', 'end', 'broken', 'again', 'mopup'] as const;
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

export function attach(to: Counter): void {
	counter = to;
}

/** Once a page each; sent at once, a phone may close the page without a word */
export function step(name: Step): void {
	if (!counter || reached.has(name)) {
		return;
	}

	reached.add(name);
	counter.event('step', name, Math.round(performance.now()));
	counter.flush();
}

/**
 * A length of time, ms, under a name of `Steps`: sent with them, so that the server's route stays as it is. Being short,
 * it never counts as the step a visit was left at
 */
export function measure(name: Step, ms: number): void {
	counter?.event('step', name, Math.round(ms));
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
