/** Which engine draws: the new one (docs/engine-three.md), unless the address says `?engine=old` */
export function isThreeEngine(search: string): boolean {
	return new URLSearchParams(search).get('engine') !== 'old';
}

/** The same place in the old engine, for a device on which the new one does not start */
export function getOldEngineUrl(href: string): string {
	const url = new URL(href);

	url.searchParams.set('engine', 'old');

	return url.href;
}

let isLeaving = false;

/** Nobody is left in front of an empty page. The old engine never comes here, so this cannot go round in circles */
export function fallBackToOldEngine(error: unknown): void {
	// a failure that comes with every frame asks once
	if (isLeaving) {
		return;
	}

	isLeaving = true;
	console.error(error);
	location.replace(getOldEngineUrl(location.href));
}

/** `&gpu=webgl` leaves WebGPU alone, to see what a phone without it gets */
export function isWebGLForced(search: string): boolean {
	return new URLSearchParams(search).get('gpu') === 'webgl';
}

/** A finger as the main pointer: less memory and fewer pixels */
export function isPhone(): boolean {
	return window.matchMedia('(pointer: coarse)').matches;
}
