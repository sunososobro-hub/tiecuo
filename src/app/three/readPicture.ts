import type {PictureDone, PictureJob} from "~/app/three/pictureWorker";

const waiting: Map<number, (pixels: Uint8ClampedArray | null) => void> = new Map();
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
		worker.addEventListener('message', ({data: {id, pixels}}: MessageEvent<PictureDone>) => {
			waiting.get(id)?.(pixels);
			waiting.delete(id);
		});
	}

	return worker;
}

/** The pixels of a picture in this size, read beside the game. Null where the browser cannot do that: then the page has to */
export default function readPicture(url: string, size: number, isFlipped: boolean): Promise<Uint8ClampedArray | null> {
	const helper = getWorker();

	if (!helper) {
		return Promise.resolve(null);
	}

	return new Promise(resolve => {
		const job: PictureJob = {id: ++count, url, size, isFlipped};

		waiting.set(job.id, resolve);
		helper.postMessage(job);
	});
}
