// The careful cut for the photo of a selfie (#1441), partmoor `portrait`. It is of no use without the 14 MB it fetches itself, so it comes with them
// and not with the game: one fixed commit, and the browser runs it only if it is the very file that was looked at. Not there: the quick cut is in the photo

export interface Portrait {
	readonly loaded: boolean;
	load(): Promise<void>;
	cut(source: HTMLVideoElement | HTMLCanvasElement, options?: {guard?: HTMLCanvasElement}): Promise<HTMLCanvasElement>;
	release(): void;
}

export interface PortraitPart {
	createPortrait(options: object): Portrait;
	/** '' | 'missing' | 'saving' | 'memory': why this device had better not fetch the rest */
	portraitTrouble(options: object): string;
}

export const PortraitFile = {
	url: 'https://cdn.jsdelivr.net/gh/sunososobro-hub/partmoor@c77c42869ab731ed39ffdc4783cd83f4885dc870/dist/portrait.js',
	integrity: 'sha384-DrztP2+d+clHr6QlaRe+xaIwDstYpKb2oFccU9R88D95cf9w1LLCzKx25h/QiFL1'
};

let loading: Promise<PortraitPart> = null;

export function loadPortraitPart(): Promise<PortraitPart> {
	loading ??= new Promise<PortraitPart>((resolve, reject) => {
		const script = document.createElement('script');

		script.crossOrigin = 'anonymous';
		script.referrerPolicy = 'no-referrer';
		script.integrity = PortraitFile.integrity;
		script.src = PortraitFile.url;
		script.onload = (): void => resolve(Partmoor as unknown as PortraitPart);
		script.onerror = (): void => reject(new Error('portrait: the part did not come'));
		document.head.append(script);
	}).catch(error => {
		// asked for again with the next selfie
		loading = null;
		throw error;
	});

	return loading;
}
