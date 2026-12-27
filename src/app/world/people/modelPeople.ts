import ModelLibrary from "../ModelLibrary";
import createPacer from "../pacer";
import {deadPictureOf, Neighbours} from "./characters";
import createNeighbour, {Opened} from "./neighbour";
import {PersonBody} from "./PeopleLoader";
import readPerson from "./readPerson";

/** Phones load fewer people and smaller pictures */
export const PhoneLike = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches);
const PictureSize = PhoneLike ? 512 : 1024;
const Kinds = PhoneLike ? 4 : 8;
const Options: ImageBitmapOptions = {premultiplyAlpha: 'none', colorSpaceConversion: 'none'};

async function openPicture(blob: Blob, most: number): Promise<ImageBitmap> {
	const bitmap = await createImageBitmap(blob, Options);

	if (bitmap.width <= most) {
		return bitmap;
	}

	const smaller = await createImageBitmap(bitmap, {...Options, resizeWidth: most, resizeHeight: most, resizeQuality: 'high'});
	bitmap.close();

	return smaller;
}

const opened: Map<string, Promise<Opened>> = new Map();

/** A person of #322 with their pictures no larger than `size`. Each file once, however often somebody chooses anew */
export function openPerson(path: string, size: number): Promise<Opened> {
	if (!opened.has(path)) {
		const coming = ModelLibrary.loadRemote(path).then(async file => {
			const person = readPerson(file);

			// the third is half as large as the others
			return {person, bitmaps: await Promise.all(person.pictures.map((blob, i) => openPicture(blob, i === 2 ? size / 2 : size)))};
		});

		coming.catch(() => opened.delete(path));
		opened.set(path, coming);
	}

	return opened.get(path);
}

/**
 * @param dead how many of the looks, from the first, are also seen dead
 * @returns `looks` different neighbours, or null when the library does not have them all
 */
export default async function loadNeighbours(looks: number, dead: number): Promise<PersonBody[] | null> {
	try {
		const kinds = Neighbours.slice(0, Kinds);
		const files = await Promise.all(kinds.map(async (kind, i) => {
			const [body, picture] = await Promise.all([
				openPerson(kind.path, PictureSize),
				i >= dead ? null : ModelLibrary.loadRemote(deadPictureOf(kind)).then(file => openPicture(new Blob([file], {type: 'image/webp'}), PictureSize))
			]);

			return {kind, body, picture};
		}));
		const pace = createPacer();
		const people: PersonBody[] = [];

		for (let look = 0; look < looks; look++) {
			const {kind, body, picture} = files[look % files.length];

			people.push(createNeighbour(body, picture, kind, look));
			await pace();
		}

		return people;
	} catch (e) {
		console.error('The neighbours keep their simpler bodies', e);

		return null;
	}
}
