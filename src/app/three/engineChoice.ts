/** Which engine draws, from the address: the new one unless `?engine=old` asks for the old one (docs/engine-three.md) */
export function isThreeEngine(search: string): boolean {
	return new URLSearchParams(search).get('engine') !== 'old';
}

/** `&gpu=webgl` leaves WebGPU alone, to see what a phone without it gets */
export function isWebGLForced(search: string): boolean {
	return new URLSearchParams(search).get('gpu') === 'webgl';
}

/** A finger as the main pointer: less memory and fewer pixels */
export function isPhone(): boolean {
	return window.matchMedia('(pointer: coarse)').matches;
}

let isLeaving = false;

/**
 * When the new engine cannot draw: the page again with the old one. A canvas that one engine has had
 * cannot be given to the other, so this is a reload and not a swap; the place stays in the address.
 */
export function useOldEngine(reason: unknown): void {
	if (isLeaving) {
		return;
	}

	isLeaving = true;
	console.error('The new engine failed, taking the old one', reason);

	const url = new URL(location.href);
	url.searchParams.set('engine', 'old');
	location.replace(url.href);
}
