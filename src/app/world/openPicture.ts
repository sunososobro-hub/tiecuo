import {openBeside} from "~/app/world/pictureHelper";
import shrinkPicture from "~/app/world/shrinkPicture";

/** Opens a picture and lets go of the full size at once when a phone keeps a smaller one (`Limits` in device.ts) */
export default async function openPicture(blob: Blob, options: ImageBitmapOptions, widest: number): Promise<ImageBitmap> {
	const small = Number.isFinite(widest) ? await openBeside(blob, options, widest) : null;

	return small ?? shrinkPicture(blob, options, widest);
}
