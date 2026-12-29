// One picture for all the parts that show the same one (#786). Furniture takes its cloth, wood and metal from a few files: opened for every
// part anew, each was a picture of its own on the graphics card, the linen nine times over. The three.js side keeps a texture for every
// picture, so the same ImageBitmap means one texture.
// 自己寫 圖片共用：partmoor 沒有管解好的圖的零件

export default function createSharedPictures<T>(): (key: string, open: () => Promise<T>) => Promise<T> {
	const pictures: Map<string, Promise<T>> = new Map();

	return (key: string, open: () => Promise<T>): Promise<T> => {
		let picture = pictures.get(key);

		if (!picture) {
			picture = open().catch(e => {
				// asked for again with the next model
				pictures.delete(key);
				throw e;
			});
			pictures.set(key, picture);
		}

		return picture;
	};
}
