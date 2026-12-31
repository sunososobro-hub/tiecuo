// What the player is told of the garden under water (#1118): how far it is while one waits for it (gardenCover.ts), and why one
// is in the water of the reef instead. `?garden=1` in the address says all of it all the time, to be read off a phone;
// `?garden=retry` also forgets what went wrong there before

/** `failed`: not again on this page */
export type GardenState = 'none' | 'loading' | 'ready' | 'in' | 'failed';

export interface GardenStatus {
	state: GardenState;
	/** 0 to 1 */
	share: number;
	/** What is being done, in the words of the garden */
	step: string;
	/** Why it is not there: a key of `Reasons`, or what the browser said. Empty while nothing is wrong */
	why: string;
	/** Seconds it took to get ready, 0 before */
	took: number;
	/** Seconds from going under to being in, the last time; undefined before */
	waited?: number;
}

export const createStatus = (state: GardenState = 'none', why: string = ''): GardenStatus => ({state, share: 0, step: '', why, took: 0});

const Reasons: Record<string, string> = {
	off: '這個版本關掉了',
	webgl: '這個瀏覽器沒有用上 WebGPU',
	small: '這支手機的記憶體不夠',
	broken: '上次在這支手機跑不動',
	late: '等太久沒準備好',
	slow: '這支手機跑起來太慢',
	lost: '顯示卡中斷了',
	page: '檔案沒有載到'
};

/** The first word says which one; what else there is, is for the one who repairs it */
export const getReason = (why: string): string => Reasons[why.split(' ')[0]] ?? '沒有成功啟動';

export type Wish = 'show' | 'retry' | null;

export function getWish(search: string): Wish {
	const asked = new URLSearchParams(search).get('garden');

	return asked === 'retry' ? 'retry' : asked === null || asked === '0' ? null : 'show';
}

/** For somebody under water who is not in the garden; null: nothing to say */
export function getLine({state, share, why}: GardenStatus): string | null {
	switch (state) {
		case 'failed':
			// switched off for everybody: nobody misses anything
			return why === 'off' ? null : `完整的水下世界開不了：${getReason(why)}。先看簡化版`;
		case 'none':
		case 'loading':
			return `水下世界準備中 ${Math.min(99, Math.floor(share * 100))}%，好了會自動進去`;
		default:
			return null;
	}
}

const StateNames: Record<GardenState, string> = {none: '沒準備', loading: '載入中', ready: '就緒', in: '在裡面', failed: '失敗'};

/** All there is to know, a line each */
export function describeStatus(status: GardenStatus, facts: Record<string, unknown>): string {
	const {state, share, step, why, took, waited} = status;

	return [
		`水下世界：${StateNames[state]}${state === 'loading' ? ` ${Math.floor(share * 100)}% ${step}` : ''}`,
		why && `原因：${getReason(why)}（${why}）`,
		took && `準備花了 ${took.toFixed(1)} 秒`,
		waited !== undefined && `上次下潛等了：${waited.toFixed(1)} 秒`,
		...Object.entries(facts).filter(([, value]) => value !== undefined && value !== '').map(([name, value]) => `${name}：${value}`)
	].filter(Boolean).join('\n');
}

export function put(tag: string, style: string, text: string = ''): HTMLElement {
	const element = document.createElement(tag);

	element.style.cssText = style;
	element.textContent = text;
	document.body.append(element);

	return element;
}

/** Seconds the reason is read for, each time one goes under */
const ReasonTime = 8;

/** The small line under water. `update` in every frame: whether one is under without the garden */
export function createNotice(): {update(isUnder: boolean, status: GardenStatus, seconds: number): void} {
	let element: HTMLElement = null;
	let shown: string = null;
	let underFor = 0;

	return {
		update(isUnder: boolean, status: GardenStatus, seconds: number): void {
			underFor = isUnder ? underFor + seconds : 0;

			const line = isUnder && !(status.state === 'failed' && underFor > ReasonTime) ? getLine(status) : null;

			if (line === shown) {
				return;
			}

			shown = line;

			if (line === null) {
				element?.remove();
				element = null;
				return;
			}

			element ??= put('div', 'position:fixed;left:50%;top:22%;transform:translateX(-50%);width:max-content;max-width:80%;box-sizing:border-box;z-index:99980;' +
				'pointer-events:none;padding:8px 16px;border-radius:8px;background:#03131cb3;color:#e8fbff;font:600 15px/1.6 system-ui,sans-serif;text-align:center');
			element.dataset.garden = 'notice';
			element.textContent = line;
		}
	};
}

/** `?garden=1`: over everything, also while one is in */
export function createPanel(): (text: string) => void {
	let element: HTMLElement = null;

	return (text: string): void => {
		element ??= put('div', 'position:fixed;left:calc(8px + env(safe-area-inset-left));top:30%;max-width:60%;box-sizing:border-box;z-index:99995;pointer-events:none;' +
			'padding:6px 10px;border-radius:6px;background:#000b;color:#fff;font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere');
		element.dataset.garden = 'status';

		if (element.textContent !== text) {
			element.textContent = text;
		}
	};
}
