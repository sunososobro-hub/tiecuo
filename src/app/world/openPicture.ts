import '../../../partmoor/smooth/pictures.js';

/** One for the whole game, made with the first picture: by then the release of partmoor has been chosen */
let pictures: PartmoorPictures;

const getPictures = (): PartmoorPictures => pictures ??= Partmoor.createPictures();

/** Opens a picture and lets go of the full size at once when a phone keeps a smaller one (`Limits` in device.ts) */
export default function openPicture(blob: Blob, options: ImageBitmapOptions, widest: number): Promise<ImageBitmap> {
	return getPictures().open(blob, options, widest);
}

/** The pixels of a picture in this size, read beside the game. Null where the browser cannot do that: then the page has to */
export function readPicture(url: string, size: number, isFlipped: boolean): Promise<Uint8ClampedArray | null> {
	return getPictures().read(url, size, isFlipped);
}
