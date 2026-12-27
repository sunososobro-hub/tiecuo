/** The size a picture is kept in: no wider than `widest`, its shape stays */
export function fitPicture(width: number, height: number, widest: number): {width: number; height: number} {
	const scale = Math.min(1, widest / width);

	return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))};
}

/** Opens a picture and lets go of the full size at once when a phone keeps a smaller one (`Limits` in device.ts) */
export default async function openPicture(blob: Blob, options: ImageBitmapOptions, widest: number): Promise<ImageBitmap> {
	const full = await createImageBitmap(blob, options);
	const {width, height} = fitPicture(full.width, full.height, widest);

	if (width === full.width) {
		return full;
	}

	const small = await createImageBitmap(full, {...options, resizeWidth: width, resizeHeight: height, resizeQuality: 'high'});

	full.close();

	return small;
}
