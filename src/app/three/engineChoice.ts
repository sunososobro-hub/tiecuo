import startRecord from "~/app/startRecord";
import lossRecord, {describeReason} from "~/app/lossRecord";
import {showRestart} from "~/app/startNotice";
import {broken, failed} from "~/app/playStats";
import {reloadIfStale} from "~/app/staleReload";

/** The same place in the light picture on WebGL */
export function getLightUrl(href: string): string {
	const url = new URL(href);

	url.searchParams.set('light', '1');

	return url.href;
}

/**
 * What comes after a start that went wrong: the light picture on WebGL. The step is in the address, so without storage too it is one way only,
 * and then nothing loads by itself any more (#593)
 */
export function getNextTry(href: string, light: boolean): string | null {
	return light ? null : getLightUrl(href);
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

	// a new version went live while this page was open: not the device's fault, so the same picture again (#929)
	if (reloadIfStale(error)) {
		return;
	}

	startRecord.fail(error);

	const next = getNextTry(location.href, startRecord.isLight);

	failed('start', false, error);
	broken('start');

	if (next) {
		location.replace(next);
	} else {
		showRestart('遊戲沒辦法開始。先關掉其他分頁，再試一次。', 'start');
	}
}

/** The graphics card was taken away. A phone does that when memory runs out: loading again by itself would only run into the same wall */
export function stopDrawing(reason: unknown): void {
	if (isLeaving) {
		return;
	}

	isLeaving = true;

	if (document.visibilityState === 'visible') {
		startRecord.lose(describeReason(reason));
	} else {
		startRecord.noteError(describeReason(reason));
	}

	failed('lost', document.visibilityState !== 'visible', describeReason(reason));
	showRestart('畫面斷掉了，進度有存。', 'lost', lossRecord.close(reason));
}

/** `&gpu=webgl` leaves WebGPU alone, to see what a phone without it gets */
export function isWebGLForced(search: string): boolean {
	return new URLSearchParams(search).get('gpu') === 'webgl' || startRecord.isLight;
}

/** A finger as the main pointer: less memory and fewer pixels */
export function isPhone(): boolean {
	return window.matchMedia('(pointer: coarse)').matches;
}

/** Phones let go of what they do not need (#593). A computer keeps everything as it was */
export const savesMemory: boolean = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
