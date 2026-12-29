import startRecord from "~/app/startRecord";
import lossRecord, {describeReason} from "~/app/lossRecord";
import {showRestart} from "~/app/startNotice";
import {noteFailed, noteLost, step} from "~/app/playStats";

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

/** The same place in the light picture on WebGL */
export function getLightUrl(href: string): string {
	const url = new URL(href);

	url.searchParams.set('light', '1');

	return url.href;
}

/**
 * What comes after a start that went wrong. Each step is in the address, so without storage too it is one way only:
 * a computer tries the old engine, a phone the light picture (the old engine needs more memory than the new one), and then nothing loads by itself any more (#593)
 */
export function getNextTry(href: string, phone: boolean, light: boolean): string | null {
	const {search} = new URL(href);

	if (!isThreeEngine(search) || (phone && light)) {
		return null;
	}

	return phone ? getLightUrl(href) : getOldEngineUrl(href);
}

let isLeaving = false;

/** Nobody is left in front of an empty page, and it does not go round in circles */
export function giveUp(error: unknown): void {
	// a failure that comes with every frame asks once
	if (isLeaving) {
		return;
	}

	isLeaving = true;
	console.error(error);
	startRecord.fail(error);

	const next = getNextTry(location.href, isPhone(), startRecord.isLight);

	noteFailed(error);
	step('broken');

	if (next) {
		location.replace(next);
	} else {
		showRestart('遊戲沒辦法開始。先關掉其他分頁，再試一次。');
	}
}

/** The graphics card was taken away. A phone does that when memory runs out: loading again by itself would only run into the same wall */
export function stopDrawing(reason: unknown): void {
	if (isLeaving) {
		return;
	}

	isLeaving = true;

	if (document.visibilityState === 'visible') {
		startRecord.fail(describeReason(reason));
	} else {
		startRecord.noteError(describeReason(reason));
	}

	noteLost(document.visibilityState !== 'visible');
	showRestart('畫面斷掉了，進度有存。', lossRecord.close(reason));
}

/** `&gpu=webgl` leaves WebGPU alone, to see what a phone without it gets */
export function isWebGLForced(search: string): boolean {
	return new URLSearchParams(search).get('gpu') === 'webgl' || startRecord.isLight;
}

/** A finger as the main pointer: less memory and fewer pixels */
export function isPhone(): boolean {
	return window.matchMedia('(pointer: coarse)').matches;
}

/** Phones let go of what the new engine does not need (#593). A computer keeps everything as it was */
export const savesMemory: boolean = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches && isThreeEngine(location.search);
