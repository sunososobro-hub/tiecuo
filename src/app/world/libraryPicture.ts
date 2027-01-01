import ModelLibrary from "~/app/world/ModelLibrary";
import openPicture from "~/app/world/openPicture";
import createSharedPictures from "~/app/world/interiors/sharePictures";

const share = createSharedPictures<ImageBitmap>();

/**
 * A picture file of the model library no wider than `widest`, opened once however many models show it: the same ImageBitmap is one texture on the
 * graphics card. The woods and the trees of the map had theirs twice, each kind of litter its own (#1082). Nobody may close it
 */
export default function openLibraryPicture(path: string, widest: number): Promise<ImageBitmap> {
	return share(`${path} ${widest}`, async () => openPicture(
		// what is cut out has its color beyond its edge too, or it gets a dark seam
		new Blob([await ModelLibrary.loadRemote(path)]), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'}, widest
	));
}
