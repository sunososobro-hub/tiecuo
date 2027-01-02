import {fetchReserved} from "~/app/three/sceneryModels";
import type {Card} from "~/app/world/play/PlayPanel";
import type {LotsFile} from "~/lib/scenery/play";

// The lots of the temples of the island (#1033, #1194): asked for when somebody is about to draw one

const Digits = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 1 to 100 */
export const inChinese = (n: number): string => n === 100 ? '一百' :
	(n >= 20 ? Digits[Math.floor(n / 10)] : '') + (n >= 10 ? '十' : '') + Digits[n % 10];

let coming: Promise<LotsFile> = null;

export function loadLots(): Promise<LotsFile> {
	if (!coming) {
		const read = (file: ArrayBuffer): any => JSON.parse(new TextDecoder().decode(file));

		coming = Promise.all([fetchReserved('town', 'lots.json'), fetchReserved('temple', 'fortunes.json')])
			.then(([lots, old]) => ({...read(lots), poems: {...read(lots).poems, guanyin: read(old).poems}}));
		coming.catch(() => coming = null);
	}

	return coming;
}

/** @param n from 1 on */
export function getLot(lots: LotsFile, set: string, n: number): Card {
	const {title, poems, about, said} = lots.sets[set];
	const name = lots.titles[poems]?.[n - 1];
	const [whole, ...each] = said[n - 1];

	return {
		title: `${title}　第${inChinese(n)}籤${name ? `　${name}` : ''}`,
		lines: lots.poems[poems][n - 1],
		more: {label: '解籤', card: {
			title: `第${inChinese(n)}籤　解曰`,
			rows: [['', whole], ...about.map((word, i): [string, string] => [word, each[i]]).filter(([, text]) => text)]
		}}
	};
}
