import shrinkPicture from "~/app/world/shrinkPicture";

/** Opens pictures beside the game: decoding, shrinking and reading one back took the main thread of a phone up to half a second (#598) */
export interface PictureJob {
	id: number;
	url: string;
	size: number;
	isFlipped: boolean;
}

export interface BitmapJob {
	id: number;
	blob: Blob;
	options: ImageBitmapOptions;
	/** Pixels, no wider: its shape stays */
	widest: number;
}

export interface PictureDone {
	id: number;
	/** RGBA of a PictureJob, a bitmap of the other. Null when it did not work out */
	result: Uint8ClampedArray | ImageBitmap | null;
}

const canvases: Map<number, OffscreenCanvasRenderingContext2D> = new Map();

function getContext(size: number): OffscreenCanvasRenderingContext2D {
	if (!canvases.has(size)) {
		canvases.set(size, new OffscreenCanvas(size, size).getContext('2d', {willReadFrequently: true}) as OffscreenCanvasRenderingContext2D);
	}

	return canvases.get(size);
}

async function readPixels({url, size, isFlipped}: PictureJob): Promise<Uint8ClampedArray> {
	// the page has just loaded it, so it does not come over the network again
	const response = await fetch(url, {cache: 'force-cache'});

	if (!response.ok) {
		throw new Error(`${response.status}`);
	}

	const image = await createImageBitmap(await response.blob());
	const context = getContext(size);

	context.setTransform(1, 0, 0, isFlipped ? -1 : 1, 0, isFlipped ? size : 0);
	context.clearRect(0, 0, size, size);
	context.drawImage(image, 0, 0, size, size);
	image.close();

	return context.getImageData(0, 0, size, size).data;
}

const page = self as unknown as Worker;

page.addEventListener('message', async ({data}: MessageEvent<PictureJob | BitmapJob>) => {
	const work: Promise<Uint8ClampedArray | ImageBitmap> = 'blob' in data ? shrinkPicture(data.blob, data.options, data.widest) : readPixels(data);
	const result = await work.catch((): null => null);
	const done: PictureDone = {id: data.id, result};

	page.postMessage(done, result ? [result instanceof ImageBitmap ? result : result.buffer] : []);
});
