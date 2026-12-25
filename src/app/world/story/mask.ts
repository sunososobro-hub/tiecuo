/**
 * The people's picture with a surgical mask painted on every face. The faces are 4 x 2 tiles of the picture, and the
 * mouth sits at the same place in each (the same numbers as the mask of `/street/`).
 */
export default async function maskedPicture(picture: ImageBitmap): Promise<ImageBitmap> {
	const canvas = document.createElement('canvas');
	canvas.width = picture.width;
	canvas.height = picture.height;

	const context = canvas.getContext('2d');
	const width = picture.width / 4;
	const height = picture.height / 2;
	context.drawImage(picture, 0, 0);

	for (let i = 0; i < 8; i++) {
		const x = (i % 4 + 0.5) * width;
		const y = (Math.floor(i / 4) + 0.56) * height;

		context.fillStyle = '#7fb4cc';
		context.fillRect(x - 0.12 * width, y - 0.1 * height, 0.24 * width, 0.2 * height);
	}

	return createImageBitmap(canvas, {premultiplyAlpha: 'none'});
}
