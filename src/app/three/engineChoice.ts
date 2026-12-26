/** Which engine draws, from the address: `?engine=three` is the new one (docs/engine-three.md) */
export function isThreeEngine(search: string): boolean {
	return new URLSearchParams(search).get('engine') === 'three';
}

/** `&gpu=webgl` leaves WebGPU alone, to see what a phone without it gets */
export function isWebGLForced(search: string): boolean {
	return new URLSearchParams(search).get('gpu') === 'webgl';
}

/** A finger as the main pointer: less memory and fewer pixels */
export function isPhone(): boolean {
	return window.matchMedia('(pointer: coarse)').matches;
}
