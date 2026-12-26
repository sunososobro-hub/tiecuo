/**
 * The people's picture with dead skin and blood on it (#4). Where things are on the one picture everybody shares: faces
 * and arms in the left three quarters and the lower half of the next eighth, eyes above that (the same as `/street/`).
 */
export default async function deadPicture(picture: ImageBitmap): Promise<ImageBitmap> {
	const canvas = document.createElement('canvas');
	canvas.width = picture.width;
	canvas.height = picture.height;

	const context = canvas.getContext('2d');
	const {width, height} = picture;
	context.drawImage(picture, 0, 0);
	// only where there is a picture already: what is see-through stays so
	context.globalCompositeOperation = 'source-atop';

	context.fillStyle = 'rgba(96, 122, 92, 0.62)';
	context.fillRect(0, 0, width * 0.75, height);
	context.fillRect(width * 0.75, height * 0.75, width * 0.125, height * 0.25);
	context.fillStyle = 'rgba(214, 208, 190, 0.85)';
	context.fillRect(width * 0.75, height * 0.5, width * 0.125, height * 0.25);

	// blood: always the same blots
	let seed = 4;
	const random = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
	context.fillStyle = 'rgba(96, 12, 8, 0.8)';

	for (let i = 0; i < 260; i++) {
		context.beginPath();
		context.arc(random() * width, random() * height, (0.003 + random() ** 3 * 0.016) * width, 0, Math.PI * 2);
		context.fill();
	}

	return createImageBitmap(canvas, {premultiplyAlpha: 'none'});
}
