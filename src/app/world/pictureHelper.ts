import type {BitmapJob, PictureDone, PictureJob} from "~/app/world/pictureWorker";

type Result = PictureDone['result'];

const waiting: Map<number, (result: Result) => void> = new Map();
let worker: Worker | null = null;
let isBroken = false;
let count = 0;

function giveUp(): void {
	isBroken = true;
	worker = null;
	waiting.forEach(resolve => resolve(null));
	waiting.clear();
}

function getWorker(): Worker | null {
	if (!worker && !isBroken) {
		if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
			isBroken = true;

			return null;
		}

		try {
			worker = new Worker(new URL('./pictureWorker.ts', import.meta.url));
		} catch (e) {
			isBroken = true;

			return null;
		}

		worker.addEventListener('error', giveUp);
		worker.addEventListener('message', ({data: {id, result}}: MessageEvent<PictureDone>) => {
			waiting.get(id)?.(result);
			waiting.delete(id);
		});
	}

	return worker;
}

function ask(job: Omit<PictureJob, 'id'> | Omit<BitmapJob, 'id'>): Promise<Result> {
	const helper = getWorker();

	if (!helper) {
		return Promise.resolve(null);
	}

	return new Promise(resolve => {
		const id = ++count;

		waiting.set(id, resolve);
		helper.postMessage({...job, id});
	});
}

/** The pixels of a picture in this size, read beside the game. Null where the browser cannot do that: then the page has to */
export async function readPicture(url: string, size: number, isFlipped: boolean): Promise<Uint8ClampedArray | null> {
	return await ask({url, size, isFlipped}) as Uint8ClampedArray | null;
}

/** A picture made smaller beside the game: browsers do that in the page itself, 20 to 200 ms each (#598). Null like above */
export async function openBeside(blob: Blob, options: ImageBitmapOptions, widest: number): Promise<ImageBitmap | null> {
	return await ask({blob, options, widest}) as ImageBitmap | null;
}
