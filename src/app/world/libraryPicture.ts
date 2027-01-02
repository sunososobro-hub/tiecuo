import ModelLibrary from "~/app/world/ModelLibrary";
import createSharedPictures from "~/app/world/interiors/sharePictures";

const share = createSharedPictures<ImageBitmap>();
/** What is cut out has its color beyond its edge too, or it gets a dark seam */
const Options: ImageBitmapOptions = {premultiplyAlpha: 'none', colorSpaceConversion: 'none'};

/**
 * Not with `openPicture`: its one worker reads the two hundred pictures of the ground and the walls at the start, and the leaves would wait in
 * that line. The browser opens a file beside the game by itself, several at once
 */
async function open(path: string, widest: number, isDetail: boolean): Promise<ImageBitmap> {
	const blob = new Blob([await ModelLibrary.loadRemote(path, isDetail)]);
	const image = await createImageBitmap(blob, Options);
	const {width, height} = image;

	if (width <= widest) {
		return image;
	}

	image.close();

	// from the file again: to make an open picture smaller takes the time of the page
	return createImageBitmap(blob, {
		...Options, resizeWidth: widest, resizeHeight: Math.max(1, Math.round(height * widest / width)), resizeQuality: 'high'
	});
}

/**
 * A picture file of the model library no wider than `widest`, opened once however many models show it: the same ImageBitmap is one texture on the
 * graphics card. The woods and the trees of the map had theirs twice, each kind of litter its own (#1082). Nobody may close it
 * @param isDetail it has no bundled copy, and who asks can do without
 */
export default function openLibraryPicture(path: string, widest: number, isDetail: boolean = false): Promise<ImageBitmap> {
	return share(`${path} ${widest}`, () => open(path, widest, isDetail));
}
