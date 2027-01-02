// The picture of the game for a report (#826): the canvas alone, so no buttons or panels. It can only be read in the
// same task that drew it, so whoever asks waits for the next frame.

/** Longest side of the picture, and longest text of it: what the server takes (functions/api/report.js) */
const Side = 960;
export const MostLength = 150000;

let waiting: ((picture: string) => void)[] = [];

/** Photo mode (#1405) has its few frames drawn as sharp as the game ever is, whatever the phone plays at; `ThreeRenderSystem` looks here */
export const photoFrame: {isSharp: boolean} = {isSharp: false};

let readers: ((canvas: HTMLCanvasElement) => void)[] = [];

/** The next frame that is drawn, as it lies on the canvas: gone again once `use` has returned (photo mode, #1405) */
export function onNextFrame(use: (canvas: HTMLCanvasElement) => void): void {
	readers.push(use);
}

/** The next frame that is drawn, as a JPEG data URL; empty where none comes */
export function askShot(wait: number = 8000): Promise<string> {
	return new Promise(resolve => {
		const done = (picture: string): void => {
			clearTimeout(timer);
			waiting = waiting.filter(one => one !== done);
			resolve(picture);
		};
		const timer = setTimeout(() => done(''), wait);

		waiting.push(done);
	});
}

function read(source: HTMLCanvasElement): string {
	const scale = Math.min(1, Side / Math.max(source.width, source.height));
	const small = document.createElement('canvas');

	small.width = Math.max(1, Math.round(source.width * scale));
	small.height = Math.max(1, Math.round(source.height * scale));
	small.getContext('2d').drawImage(source, 0, 0, small.width, small.height);

	for (const quality of [0.7, 0.55, 0.4, 0.25]) {
		const picture = small.toDataURL('image/jpeg', quality);

		if (picture.startsWith('data:image/jpeg') && picture.length <= MostLength) {
			return picture;
		}
	}

	return '';
}

/** Right after a frame was drawn */
export function takeShot(): void {
	if (readers.length > 0) {
		const now = readers;
		readers = [];

		for (const use of now) {
			use(<HTMLCanvasElement>document.getElementById('canvas'));
		}
	}

	if (waiting.length === 0) {
		return;
	}

	let picture = '';

	try {
		picture = read(<HTMLCanvasElement>document.getElementById('canvas'));
	} catch (e) {
		console.warn('no picture for the report', e);
	}

	for (const done of [...waiting]) {
		done(picture);
	}
}
