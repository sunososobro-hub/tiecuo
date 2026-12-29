// The one cover over a change of place: entering the game (#734), jumping to the chase (#908), and whatever else moves
// the player far. partmoor's `loading`, whose bar keeps creeping while the page is busy.

import '../../../../partmoor/loading.js';

export interface Curtain {
	/** The bar goes on to `at` and creeps towards `next` (0 to 1) for `sec` seconds, with this line under it */
	step(at: number, next: number, sec: number, msg: string): void;
	lift(): void;
}

const hold = (e: Event): void => e.stopImmediatePropagation();

export function dropCurtain(title: string, msg: string): Curtain {
	const steps: any = {now: {at: 0, next: 0.9, sec: 20, msg}};
	const loading = Partmoor.createLoading({
		title, steps, first: 'now',
		text: {slow: '載入比較久，請再等一下…', fail: '載入出了問題，可能是連線斷了', reload: '重新整理'}, slowMs: 45000
	});
	const element = document.body.lastElementChild as HTMLElement;

	// over the buttons of the game
	element.style.zIndex = '950';
	// nothing of the game is touched through the cover; a key let go is still heard
	for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'wheel']) {
		element.addEventListener(type, e => e.stopPropagation());
	}
	window.addEventListener('keydown', hold, true);

	return {
		step: (at, next, sec, line): void => {
			steps.now = {at, next, sec, msg: line};
			loading.step('now');
		},
		lift: (): void => {
			loading.done();
			window.removeEventListener('keydown', hold, true);
		}
	};
}
