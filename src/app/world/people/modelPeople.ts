import ModelLibrary from "../ModelLibrary";
import createPacer from "../pacer";
import {deadPictureOf, deadSurfacesOf, Neighbours} from "./characters";
import createNeighbour, {Opened} from "./neighbour";
import openPicture from "~/app/world/openPicture";
import {PersonBody} from "./PeopleLoader";
import readPerson from "./readPerson";

/** Phones load fewer people and smaller pictures */
export const PhoneLike = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches);
const PictureSize = PhoneLike ? 512 : 1024;
const Kinds = PhoneLike ? 4 : 8;
const Options: ImageBitmapOptions = {premultiplyAlpha: 'none', colorSpaceConversion: 'none'};

const opened: Map<string, Promise<Opened>> = new Map();

/** A person of #322 with their pictures no larger than `size`. Each file once, however often somebody chooses anew */
export function openPerson(path: string, size: number): Promise<Opened> {
	if (!opened.has(path)) {
		const coming = ModelLibrary.loadRemote(path).then(async file => {
			const person = readPerson(file);

			// the third is half as large as the others
			return {person, bitmaps: await Promise.all(person.pictures.map((blob, i) => openPicture(blob, Options, i === 2 ? size / 2 : size)))};
		});

		coming.catch(() => opened.delete(path));
		opened.set(path, coming);
	}

	return opened.get(path);
}

/** What `loadNeighbours` asks the library for */
export const neighbourFiles = (dead: number): string[] => Neighbours.slice(0, Kinds).flatMap((kind, i) => (
	[kind.path, ...(i >= dead ? [] : [deadPictureOf(kind), ...deadSurfacesOf(kind)])]
));

/**
 * @param dead how many of the looks, from the first, are also seen dead
 * @returns `looks` different neighbours, or null when the library does not have them all
 */
export default async function loadNeighbours(looks: number, dead: number): Promise<PersonBody[] | null> {
	try {
		const kinds = Neighbours.slice(0, Kinds);
		const files = await Promise.all(kinds.map(async (kind, i) => {
			const size = PhoneLike ? PictureSize : kind.pixels ?? PictureSize;
			const open = (path: string, pixels: number): Promise<ImageBitmap> => (
				ModelLibrary.loadRemote(path).then(file => openPicture(new Blob([file], {type: 'image/webp'}), Options, pixels))
			);
			const [body, picture, ...surfaces] = await Promise.all([
				openPerson(kind.path, size),
				i >= dead ? null : open(deadPictureOf(kind), size),
				// as in the model, the last is half as large as the others
				...(i >= dead ? [] : deadSurfacesOf(kind)).map((path, k) => open(path, k === 1 ? size / 2 : size))
			]);

			return {kind, body, picture, surfaces};
		}));
		const pace = createPacer();
		const people: PersonBody[] = [];

		for (let look = 0; look < looks; look++) {
			const {kind, body, picture, surfaces} = files[look % files.length];

			// the second of a kind gets the second face, and so on: the first stays as it was made
			const face = kind.hasFaces ? Math.floor(look / files.length) : 0;

			people.push(createNeighbour(body, picture, kind, look, surfaces, face));
			await pace();
		}

		return people;
	} catch (e) {
		console.error('The neighbours keep their simpler bodies', e);

		return null;
	}
}
