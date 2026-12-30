// The home page never came (#967): after a while, say where it was waiting and offer to load again. Never by itself.
// 自己寫 載入太久提示：partmoor 的 loading 要等它自己的程式到了才有，這裡要在那之前就能出現
import {isPastLoading, stalled} from './playStats';

export const StallMs = 15000;
const CheckMs = 1000;
const Id = 'stall-notice';

type Stage = Parameters<typeof stalled>[0];

/** A plain box of its own: nothing else of the game may have arrived */
export function showStall(reload = (): void => location.reload()): void {
	if (document.getElementById(Id)) {
		return;
	}

	const box = document.createElement('div');
	const text = document.createElement('p');
	const button = document.createElement('button');

	box.id = Id;
	box.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;' +
		'justify-content:center;padding:24px;text-align:center;background:#14161a;color:#fff;font:16px/1.6 sans-serif';
	text.textContent = '載入比平常久，可能是網路卡住了。可以再等一下，或重新載入。';
	button.textContent = '重新載入';
	button.style.cssText = 'min-width:160px;min-height:48px;border:0;border-radius:8px;background:#fff;color:#14161a;font:700 16px sans-serif';
	button.onclick = reload;
	box.append(text, button);
	// beside <body>, not in it: a phone's body lies on its side (sideways/turn.ts), this is read as the phone is held
	document.documentElement.append(box);
}

/** `reach` tells what is being waited for now */
export function watchStall(): {reach(stage: Stage): void} {
	let stage: Stage = 'parts';
	let waited = 0;
	let isTold = false;

	const timer = setInterval(() => {
		// it came after all
		if (isPastLoading()) {
			document.getElementById(Id)?.remove();
			clearInterval(timer);
			return;
		}

		// a page that is put away is not being waited for
		if (isTold || document.hidden) {
			return;
		}

		waited += CheckMs;

		if (waited >= StallMs) {
			isTold = stalled(stage);
			showStall();
		}
	}, CheckMs);

	return {
		reach: (next: Stage): void => {
			stage = next;
		}
	};
}
