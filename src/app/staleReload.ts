// A page left open while a new version goes live asks for code files that are gone (#929): load again, once per tab.
// 自己寫 過期重載：partmoor 的 loading 只有按鈕讓人自己重載
import {failed} from "~/app/playStats";

const Key = 'tiecuo-stale-reload';

export function isChunkError(error: unknown): boolean {
	const {name, message} = (error ?? {}) as {name?: string; message?: string};

	return name === 'ChunkLoadError' || /Loading (CSS )?chunk \S+ failed/.test(String(message ?? error));
}

/**
 * True when the page is loading again and there is nothing more to do. Without storage nothing is loaded again:
 * it could not be told that it has been tried, and would go round in circles
 */
export function reloadIfStale(error: unknown, reload = (): void => location.reload()): boolean {
	if (!isChunkError(error)) {
		return false;
	}

	try {
		if (sessionStorage.getItem(Key)) {
			return false;
		}

		sessionStorage.setItem(Key, '1');
	} catch (e) {
		return false;
	}

	// counted as usual, so that `recovered` tells whether loading again helped
	failed('start', false, error);
	reload();

	return true;
}
