// The old entry imports functions at module scope (drive, forest, grass). Select the release before
// any consumer evaluates; never swap functions while a player is driving or a frame is being drawn.
import './sideways/turn';
import './partmoorLocal';
import {createStats} from '../../partmoor/net/stats.js';
import {attach, failed, isTestTraffic, step, watchHomeStay} from './playStats';
import {reloadIfStale} from './staleReload';
import {showStall, watchStall} from './stallWatch';
import {choosePartmoor, PartmoorBundle, Pin} from './partmoorRelease';

// Identical transform to webpack's bundled parts: safe-area and viewport units must follow the
// rotated game on phones (#607), even when the original script is served from a CDN.
const transform: (source: string) => string = require('../../tools/turn-loader.js');
const host = globalThis as unknown as {Partmoor: PartmoorBundle; partmoorSource?: string};

export function evaluateParts(sources: string[]): Promise<PartmoorBundle> {
	return new Promise((resolve, reject) => {
		// A single script stages every part synchronously. Always restore the live object, even if
		// evaluation throws or the caller has already timed out. Only the caller publishes a complete bundle.
		const body = [
			'(() => { const saved = globalThis.Partmoor; try { globalThis.Partmoor = {parts: {}};',
			...sources.map(transform),
			'document.currentScript.partmoorResult = globalThis.Partmoor; } finally { globalThis.Partmoor = saved; } })();'
		].join('\n');
		const url = URL.createObjectURL(new Blob([body], {type: 'text/javascript'}));
		const script = document.createElement('script') as HTMLScriptElement & {partmoorResult?: PartmoorBundle};
		const finish = (result?: PartmoorBundle): void => {
			script.remove();
			URL.revokeObjectURL(url);
			if (result) resolve(result);
			else reject(new Error('Partmoor release could not be evaluated'));
		};
		script.onload = (): void => finish(script.partmoorResult);
		script.onerror = (): void => finish();
		script.src = url;
		document.head.append(script);
	});
}

async function start(): Promise<void> {
	// before anything large is fetched: who leaves while it loads is counted too (#839)
	try {
		attach(createStats({game: 'tiecuo', dev: isTestTraffic(location.hostname, location.search, navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent))}));
		step('load');
		watchHomeStay();
	} catch (e) {
		console.warn('No counting', e);
	}

	const stall = watchStall();
	const local = host.Partmoor;
	const skip = new URLSearchParams(location.search).get('partmoor') === 'local';
	// An immutable URL previously validated by this game can be fetched immediately; the
	// manifest still controls updates and rollbacks. Private mode/storage errors are harmless.
	// A new reviewed pin invalidates the preceding deployment's cached fallback once.
	const key = 'partmoor-last-release:' + Pin;
	let lastRelease = Pin;
	try { lastRelease = localStorage.getItem(key) || Pin; } catch { /* storage unavailable */ }
	const chosen = skip ? {bundle: local, source: 'local'} :
		await choosePartmoor(local, fetch.bind(globalThis), evaluateParts, undefined, lastRelease);
	if (chosen.source !== 'local') {
		try { localStorage.setItem(key, chosen.source); } catch { /* storage unavailable */ }
	}
	host.Partmoor = chosen.bundle;
	host.partmoorSource = chosen.source;
	console.info('Partmoor source:', chosen.source);
	stall.reach('app');
	try {
		await import('./App');
		stall.reach('page');
	} catch (error) {
		if (!reloadIfStale(error)) {
			failed('start', false, error);
			showStall();
			throw error;
		}
	}
}

void start();

void import('./heavyTrial').then(({Heavy}) => console.log(Heavy.length));
