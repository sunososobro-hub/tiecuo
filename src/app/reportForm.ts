// "回報問題" (#826): one press sends the record, cut down to what reportFields allows. Plain DOM, so that the page that
// says the picture is gone and the settings use the same one. Nothing is sent without the press.

import '../../partmoor/share.js';
import '../../partmoor/report.js';
import {cleanReport, NoteLength} from "~/lib/report/reportFields";

const Failed: Record<string, string> = {
	slow: '送太多次了，晚一點再試。',
	full: '今天收到的回報滿了。',
	big: '紀錄太長，送不出去。',
	off: '現在送不出去。'
};
const Small = 'margin:0;font-size:12px;line-height:1.6;opacity:.8;';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, style: string, text: string = ''): HTMLElementTagNameMap[K] {
	const made = document.createElement(tag);

	made.style.cssText = style;
	made.textContent = text;

	return made;
}

/**
 * @param getData the record as it is now
 * @param buttonStyle of the big button
 * @param getText the long record to copy where sending does not work; none where the page already has that button
 */
export function createReportForm(getData: () => unknown, buttonStyle: string, getText?: () => string): HTMLElement {
	const form = element('div', 'display:flex;flex-direction:column;align-items:center;gap:6px;width:min(100%,440px);flex-shrink:0;');
	const send = element('button', buttonStyle, '回報問題');
	const note = element('input', 'font:inherit;font-size:16px;width:100%;box-sizing:border-box;padding:8px 10px;min-height:40px;' +
		'border-radius:8px;border:1px solid currentColor;background:transparent;color:inherit;user-select:text;');
	const about = element('p', Small, '按下才送：版本、秒數、模式、畫質幀數、記憶體用量、錯誤訊息、顯示晶片、瀏覽器和系統版本。不含名字、存檔、位置。別寫個資。');
	const all = element('details', 'width:100%;font-size:12px;text-align:left;');
	const summary = element('summary', 'cursor:pointer;text-align:center;min-height:28px;', '看會送出的全文');
	const full = element('pre', 'margin:0;max-height:30vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;touch-action:pan-y;');
	const said = element('p', 'margin:0;');
	const showAll = (): void => {
		const kept = cleanReport(getData(), note.value);

		full.textContent = kept ? JSON.stringify({...kept.data, 多說的一句: kept.note}, null, 1) : '還沒有資料。';
	};

	send.type = 'button';
	send.dataset.stat = 'report-send';
	note.type = 'text';
	note.maxLength = NoteLength;
	note.placeholder = '想多說一句（選填）';
	note.setAttribute('aria-label', '想多說一句（選填，不要寫個資）');
	said.setAttribute('role', 'status');
	// the game listens for letters to walk
	for (const type of ['keydown', 'keyup']) {
		note.addEventListener(type, event => event.stopPropagation());
	}
	note.addEventListener('input', showAll);
	all.addEventListener('toggle', showAll);
	all.append(summary, full);

	send.addEventListener('click', async () => {
		send.disabled = true;
		said.textContent = '送出中…';

		const kept = cleanReport(getData(), note.value);
		const answer = kept ? await Partmoor.createReport({perDay: 10}).send(kept.data, kept.note) : {error: 'off'};

		if ('code' in answer) {
			said.textContent = `送出了，編號 ${answer.code}`;
			send.textContent = '已回報';

			return;
		}

		send.disabled = false;
		said.textContent = `${Failed[answer.error]}請用「複製紀錄」貼給我們。`;

		if (getText && !form.querySelector('[data-copy]')) {
			const copy = element('button', buttonStyle, '複製紀錄');

			copy.type = 'button';
			copy.dataset.copy = '';
			copy.dataset.stat = 'report-copy';
			copy.addEventListener('click', async () => {
				const text = getText();

				if (await Partmoor.copyText(text)) {
					copy.textContent = '複製好了，貼給我們';
				} else {
					const area = element('textarea', 'width:100%;height:20vh;font:12px/1.4 monospace;');

					area.readOnly = true;
					area.value = text;
					form.append(area);
					area.select();
				}
			});
			form.append(copy);
		}
	});

	form.append(send, note, said, about, all);

	return form;
}
