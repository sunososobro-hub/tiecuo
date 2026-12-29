import {FetchSource} from 'pmtiles';
import type {RangeResponse, Source} from 'pmtiles';

// Pieces of our map files that were downloaded once stay in this browser (#893). Cloudflare does not cache them (no cache rule for
// this kind of file on map.jovenven.com), so every piece asked for is a read of the bucket that counts, and pmtiles turns the browser's own cache off in Chrome and Edge on Windows: whoever
// looked around downloaded the same tiles again and again. The files never change (their name is their content), so nothing gets old.
// 自己寫 圖磚快取：partmoor 沒有同類零件，只有這款用圖磚

const StoreName = 'tiecuo-map';
/** Pieces kept, some 10 to 30 KB each, and how many of the oldest go when there are more */
export const MaxKept = 3000;
export const DropAtOnce = 600;
/** Pieces put away between two looks at how many there are */
export const CountEvery = 100;
/** The browser gets this long to find a piece; a slow disk must not hold up the map */
const FindTimeout = 1000;

let store: Promise<Cache | null> = null;
let added: number = 0;

/** Null where the browser has no such store or refuses it (private windows, insecure pages) */
function openStore(): Promise<Cache | null> {
	store ??= (async (): Promise<Cache | null> => {
		try {
			return await caches.open(StoreName);
		} catch (e) {
			return null;
		}
	})();

	return store;
}

async function find(key: string): Promise<ArrayBuffer | null> {
	const found = await (await openStore())?.match(key);

	return found ? found.arrayBuffer() : null;
}

async function keep(key: string, data: ArrayBuffer): Promise<void> {
	const opened = await openStore();

	if (!opened) {
		return;
	}

	try {
		await opened.put(key, new Response(data));

		if (++added % CountEvery === 0) {
			const keys = await opened.keys();

			// the oldest come first
			if (keys.length > MaxKept) {
				await Promise.all(keys.slice(0, keys.length - MaxKept + DropAtOnce).map(old => opened.delete(old)));
			}
		}
	} catch (e) {
		// the disk is full: what is there may still be read, nothing more is put away
		store = Promise.resolve(null);
	}
}

export default class KeptSource implements Source {
	private readonly source: FetchSource;

	public constructor(private readonly url: string) {
		this.source = new FetchSource(url);
	}

	public getKey(): string {
		return this.url;
	}

	public async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
		const key = `${this.url}?piece=${offset}-${length}`;
		let timer: ReturnType<typeof setTimeout>;
		const kept = await Promise.race([
			find(key).catch((): null => null),
			new Promise<null>(resolve => timer = setTimeout(() => resolve(null), FindTimeout))
		]);

		clearTimeout(timer);

		if (kept) {
			return {data: kept};
		}

		const answer = await this.source.getBytes(offset, length, signal, etag);

		// a copy: whoever asked may hand the bytes on to another thread
		keep(key, answer.data.slice(0));

		return answer;
	}
}
