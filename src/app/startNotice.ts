// What the player is told when the game does not start or stops drawing (#593). Plain DOM: it has to work when nothing else does

import startRecord, {describe} from "~/app/startRecord";

const Font = "font:16px/1.6 system-ui,'PingFang TC','Noto Sans TC',sans-serif;color:#f3ead8;";
const ButtonStyle = 'font:inherit;color:#1b1712;background:#e0b252;border:0;border-radius:8px;padding:10px 22px;min-height:44px;cursor:pointer;white-space:nowrap;';

function button(text: string, onClick: () => void): HTMLButtonElement {
	const element = document.createElement('button');

	element.type = 'button';
	element.textContent = text;
	element.style.cssText = ButtonStyle;
	element.addEventListener('click', onClick);

	return element;
}

/** Over everything, until the button is pressed. Only the first one: a second failure is a consequence of it */
export function showStop(text: string, label: string, onPress: () => void): void {
	if (document.getElementById('start-stop')) {
		return;
	}

	const cover = document.createElement('div');
	const line = document.createElement('p');

	cover.id = 'start-stop';
	cover.setAttribute('role', 'alertdialog');
	cover.style.cssText = `${Font}position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;` +
		'justify-content:center;gap:18px;padding:24px;box-sizing:border-box;text-align:center;background:rgba(16,14,11,.94);';
	line.textContent = text;
	line.style.cssText = 'margin:0;max-width:22em;';
	cover.append(line, button(label, () => {
		cover.remove();
		onPress();
	}));
	document.body.appendChild(cover);
}

export function showRestart(text: string): void {
	showStop(text, '重新開始', () => location.reload());
}

/** One sentence at the start in the light picture, with the way back */
export function showLightNotice(): void {
	const box = document.createElement('div');
	const line = document.createElement('span');

	box.id = 'light-notice';
	box.style.cssText = `${Font}font-size:14px;position:fixed;left:50%;top:calc(env(safe-area-inset-top, 0px) + 8px);transform:translateX(-50%);` +
		'z-index:99999;display:flex;align-items:center;gap:10px;width:max-content;max-width:92vw;box-sizing:border-box;padding:8px 12px;' +
		'border-radius:10px;background:rgba(16,14,11,.88);';
	line.textContent = '前幾次沒能順利進到遊戲，先用省電模式。';
	box.append(line, button('改回一般', () => {
		const url = new URL(location.href);

		startRecord.forget();
		url.searchParams.delete('light');

		if (url.href === location.href) {
			location.reload();
		} else {
			location.replace(url.href);
		}
	}));
	document.body.appendChild(box);
	setTimeout(() => box.remove(), 12000);
}

/** ?debug: what the last start left behind, to read off a real phone */
export function showLastStart(): void {
	const {last} = startRecord;
	const line = document.createElement('div');

	line.id = 'last-start';
	line.style.cssText = `${Font}font-size:12px;position:fixed;left:8px;bottom:calc(env(safe-area-inset-bottom, 0px) + 4px);z-index:99998;` +
		'max-width:70vw;padding:3px 8px;border-radius:6px;background:rgba(16,14,11,.7);pointer-events:none;';
	line.textContent = last ? describe(last) : '上次：沒有紀錄';
	document.body.appendChild(line);
}
