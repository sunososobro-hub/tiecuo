// The whole map uses one Partmoor release. No live replacement after the game has started.
export type PartmoorBundle = Record<string, unknown> & {parts: Record<string, string>};
type Fetcher = typeof fetch;

export const Pin = '976dd145fab85938c72816c484fcffb82abcebce';
const Versions = 'https://raw.githubusercontent.com/sunososobro-hub/partmoor/main/versions.json';
const CDN = 'https://cdn.jsdelivr.net/gh/sunososobro-hub/partmoor@';
const sha = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{40}$/.test(v);

export function pickRelease(versions: unknown, pin = Pin): string {
	if (versions && typeof versions === 'object') {
		const v = versions as Record<string, unknown>;
		const wanted = Object.prototype.hasOwnProperty.call(v, 'tiecuo') ? v.tiecuo : v.default;
		if (sha(wanted)) return wanted;
	}
	return pin;
}

export function complete(local: PartmoorBundle, candidate: PartmoorBundle): boolean {
	return !!candidate?.parts &&
		Object.keys(local.parts).every(name => typeof candidate.parts[name] === 'string') &&
		new Set(Object.values(candidate.parts)).size === 1 &&
		Object.keys(local).every(name => Object.prototype.hasOwnProperty.call(candidate, name) && typeof candidate[name] === typeof local[name]);
}

// Only immutable, commit-addressed code is fetched. All files must arrive before evaluating any of them.
export async function fetchRelease(local: PartmoorBundle, request: Fetcher, signal: AbortSignal): Promise<{version: string; sources: string[]}> {
	let versions: unknown = null;
	try {
		const response = await request(Versions, {signal, cache: 'no-cache'});
		if (response.ok) versions = await response.json();
	} catch (e) {
		if (signal.aborted) throw e;
		// Missing manifest: the tested release pin still works when jsDelivr is up.
	}
	const version = pickRelease(versions);
	const sources = await Promise.all(Object.keys(local.parts).map(async (name): Promise<string> => {
		const response = await request(CDN + version + '/dist/' + name + '.js', {signal, cache: 'force-cache'});
		if (!response.ok) throw new Error('partmoor: HTTP ' + response.status + ' (' + name + ')');
		return response.text();
	}));
	return {version, sources};
}

export async function choosePartmoor(local: PartmoorBundle, request: Fetcher, evaluate: (sources: string[]) => Promise<PartmoorBundle>,
	timeoutMs = 2500): Promise<{bundle: PartmoorBundle; source: string}> {
	const abort = new AbortController();
	let timer: ReturnType<typeof setTimeout>;
	const offline = {bundle: local, source: 'local'};
	const remote = async (): Promise<typeof offline> => {
		const {version, sources} = await fetchRelease(local, request, abort.signal);
		if (abort.signal.aborted) return offline;
		const candidate = await evaluate(sources);
		return !abort.signal.aborted && complete(local, candidate) ? {bundle: candidate, source: version} : offline;
	};

	try {
		return await Promise.race([remote(), new Promise<typeof offline>(resolve => {
			timer = setTimeout(() => {
				abort.abort();
				resolve(offline);
			}, timeoutMs);
		})]);
	} catch (e) {
		console.warn('Partmoor online unavailable; using bundled copy', e);
		return offline;
	} finally {
		clearTimeout(timer);
		abort.abort();
	}
}
