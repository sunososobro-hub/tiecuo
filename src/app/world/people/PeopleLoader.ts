import '../../../../partmoor/people.js';
import '../../../../partmoor/motion.js';
import readCharacter from "./readCharacter";
import characters, {Heroes} from "./characters";
import loadNeighbours, {neighbourFiles, openPerson, PhoneLike} from "./modelPeople";
import {Tuning} from "~/lib/game/tuning";
import {paint, pickDyes} from "./readPerson";
import {colorOutfit, coverBody, fitOutfit} from "./outfit";
import {Costume} from "./Cast";
import {Gear, Who} from "../../../lib/game/who";
import ModelLibrary from "../ModelLibrary";
import createPacer from "../pacer";

const Data = 'styles/taiwan/realistic/characters/people/';
const Clips = 'styles/modern/realistic/characters/people_clips.glb';
/** Walking and standing with both hands free */
const Moves = 'styles/modern/realistic/characters/people_moves.glb';
/** Bite, cut, scratch and bandage on one picture (`armWear.ts`) */
const Wounds = 'base/textures/skin/wounds.webp';
const Scared = 'base/textures/skin/scared.webp';
/** The same picture with masks / dead skin, made by meshmoor tools/people/skins.py (#330) */
const Masked = Data + 'people_masked.webp';
const Dead = Data + 'people_dead.webp';
/** How many different people there are on the street */
const Looks = 16;
const Level = 1;
/** How many of the looks can be seen as the dead */
export const DeadLooks = 6;

/** A body with its bones */
export interface PersonBody {
	mesh: PartmoorPerson['mesh'];
	bones: PartmoorPerson['bones'];
	gloved: Float32Array;
	tall: number;
	sex: PartmoorPerson['sex'];
	/** 0 young, 1 old */
	age: number;
	/** A face of its own on a model that others share (#1019): what lies on the face is fitted to the head as made and bent alike */
	face?: {asMade: PartmoorPerson['mesh']; bend: (sheet: PartmoorPerson['mesh']) => PartmoorPerson['mesh']};
	/** The same person in long sleeves (#286) */
	sleeved?: Pick<PersonBody, 'mesh' | 'gloved'>;
	/** The people of #322 know their own clothes: 'plain', 'careful', 'dead', each also with ' sleeved' */
	dress?: (clothes: string) => Pick<Costume, 'mesh' | 'picture'> & Fine;
	/** What of them shows out of a robe (#1194) */
	undress?: (isBald: boolean) => Pick<Costume, 'mesh' | 'picture'> & Fine;
}

/** What the models of #322 have more than one body and one picture */
export interface Fine {
	/** The same body with fewer triangles: middle, far */
	farther?: PartmoorPerson['mesh'][];
	/** Normals: creases, seams, pores */
	relief?: ImageBitmap;
	/** Red: how open to the sky; green: roughness */
	surface?: ImageBitmap;
}

export interface HeroBody extends Fine {
	mesh: PartmoorPerson['mesh'];
	bones: PartmoorPerson['bones'];
	picture: ImageBitmap;
	/** Height compared with the data's 1.70 m; 1 when the model has its own height */
	tall?: number;
	/** Metres, when it is known */
	height?: number;
	/** Clothes over the body, moved by the same bones (#429); drawn however far off */
	outfit?: Fine & {mesh: PartmoorPerson['mesh']; picture: ImageBitmap};
}

export interface PeopleBodies {
	models: PersonBody[];
	picture: ImageBitmap;
	/** Wounds and bandages; null when the library does not have them */
	wounds?: ImageBitmap;
	/** Eyes and a mouth wide open, to lie over a face (#773) */
	scared?: ImageBitmap;
	motions: Record<string, PartmoorMotionClip>;
}

/** Blue rubber over the hands: the points that move with the grip bones (8 and 14 of partmoor) */
function glove({color, joints, weights}: {color: Float32Array; joints: Uint8Array; weights: Uint8Array}): Float32Array {
	const gloved = color.slice();

	for (let v = 0; v < color.length / 3; v++) {
		const hand = [0, 1, 2, 3].reduce((sum, k) => sum + ([8, 14].includes(joints[v * 4 + k]) ? weights[v * 4 + k] : 0), 0);

		if (hand > 127) {
			gloved.set([0.25, 0.65, 1.25], v * 3);
		}
	}

	return gloved;
}

export interface PeopleFiles {
	maker: ReturnType<typeof Partmoor.createPeople>;
	/** The one picture everybody's skin, hair and clothes are on */
	picture: ImageBitmap;
}

let files: Promise<PeopleFiles> = null;

/** What people are made from: downloaded once, for those on foot and those on scooters */
export function loadPeopleFiles(onProgress?: (share: number) => void): Promise<PeopleFiles> {
	if (!files) {
		files = fetchPeopleFiles(onProgress);
		files.catch(() => files = null);
	} else {
		files.then(() => onProgress?.(1), () => {});
	}

	return files;
}

async function fetchPeopleFiles(onProgress?: (share: number) => void): Promise<PeopleFiles> {
	let come = 0;
	const [male, female, webp] = await Promise.all(
		['male.bin', 'female.bin', 'people.webp'].map(name => ModelLibrary.loadRemote(Data + name).then(file => {
			onProgress?.(++come / 3);

			return file;
		}))
	);

	return {
		maker: Partmoor.createPeople({male, female}),
		picture: await createImageBitmap(new Blob([webp], {type: 'image/webp'}), {premultiplyAlpha: 'none'})
	};
}

/** Masked and dead pictures from the library; the plain picture stands in until they are there */
export async function loadSkinPictures(picture: ImageBitmap): Promise<{masked: ImageBitmap; dead: ImageBitmap}> {
	const load = async (path: string): Promise<ImageBitmap> => {
		try {
			const file = await ModelLibrary.loadRemote(path, true);

			return await createImageBitmap(new Blob([file], {type: 'image/webp'}), {premultiplyAlpha: 'none'});
		} catch (e) {
			console.warn(`No ${path} in the model library yet, using the plain picture`, e);

			return picture;
		}
	};

	const [masked, dead] = await Promise.all([load(Masked), load(Dead)]);

	return {masked, dead};
}

async function loadScared(): Promise<ImageBitmap | null> {
	try {
		const file = await ModelLibrary.loadRemote(Scared);

		return await createImageBitmap(new Blob([file], {type: 'image/webp'}), {premultiplyAlpha: 'none'});
	} catch (e) {
		console.warn('Faces stay as they are', e);

		return null;
	}
}

async function loadWounds(): Promise<ImageBitmap | null> {
	try {
		const file = await ModelLibrary.loadRemote(Wounds);

		return await createImageBitmap(new Blob([file], {type: 'image/webp'}), {premultiplyAlpha: 'none'});
	} catch (e) {
		console.warn('Wounds can only be read about, not seen', e);

		return null;
	}
}

/**
 * Brings the neighbours' files into the browser's cache while the home page is up, so that `loadBodies` need not wait
 * for them (#874). One at a time, to leave room for what the home page still wants. Nothing is kept or unpacked
 */
export async function fetchPeopleAhead(saveData: boolean): Promise<void> {
	if (saveData || Tuning.loading.peopleAhead !== 1) {
		return;
	}

	for (const path of neighbourFiles(DeadLooks)) {
		await ModelLibrary.loadRemote(path);
	}
}

/** The bodies as they are, and the motions. Nothing is worked out beforehand */
export async function loadBodies(): Promise<PeopleBodies> {
	const [{picture}, wounds, scared, motions, neighbours] = await Promise.all([
		loadPeopleFiles(), loadWounds(), loadScared(), loadMotions(), loadNeighbours(Looks, DeadLooks)
	]);

	return {models: neighbours ?? await makeNeighbours(), picture, wounds, scared, motions};
}

/** The simpler people of before, when the models cannot be had */
async function makeNeighbours(): Promise<PersonBody[]> {
	const {maker} = await loadPeopleFiles();
	const models: PersonBody[] = [];
	const pace = createPacer();

	for (let seed = 0; seed < Looks; seed++) {
		const {mesh, bones, tall, sex, age} = maker.make(seed, {level: Level});

		models.push({mesh, bones, tall, sex, age, gloved: glove(mesh)});
		await pace();

		const {mesh: sleeved} = maker.make(seed, {level: Level, sleeves: true});

		models[seed].sleeved = {mesh: sleeved, gloved: glove(sleeved)};
		await pace();
	}

	return models;
}

/** How people stand and walk, for those with bones */
export async function loadMotions(): Promise<Record<string, PartmoorMotionClip>> {
	const [clips, moves] = await Promise.all([
		ModelLibrary.loadRemote(Clips),
		// without it people walk as in the old clips
		ModelLibrary.loadRemote(Moves).catch((e): ArrayBuffer => {
			console.warn('People keep their old way of walking', e);

			return null;
		})
	]);

	return {...Partmoor.readMotions(clips), ...(moves ? Partmoor.readMotions(moves) : {})};
}

/** The chosen person, close up and dressed for trouble: the same on the page where they are chosen and in the game */
async function makeHero(who: Who): Promise<{person: PartmoorPerson; picture: ImageBitmap}> {
	const {maker, picture} = await loadPeopleFiles();

	return {person: maker.make(who.seed, {level: 0, sex: who.sex, age: who.age, outfit: 'jacket'}), picture};
}

/** Phones have less room for pictures */
const PictureSize = PhoneLike ? 1024 : 2048;

/** One of the models that fits, always the same for the same person, in clothes of their own colours */
async function loadModelHero({seed, sex, age}: Pick<Who, 'seed' | 'sex' | 'age'>): Promise<HeroBody | null> {
	const fitting = Heroes.filter(hero => hero.sex === sex && hero.age === age);

	if (fitting.length === 0) {
		return null;
	}

	const {person, bitmaps: [picture, relief, surface]} = await openPerson(fitting[seed % fitting.length].path, PictureSize);
	const dyes = pickDyes(person, seed);
	const [mesh, ...farther] = person.levels.map((level, i) => paint(level, person.parts[i], dyes));

	return {mesh, farther, bones: person.bones, picture, relief, surface, tall: 1, height: person.height};
}

/** Whoever has set out before one could choose */
const FirstWho: Who = {seed: 0, sex: 'male', age: 'young', county: ''};

/** Those who live with the player (#292) */
export async function loadKin(family: {seed: number; sex: 'male' | 'female'; age: 'young' | 'middle' | 'old'}[]): Promise<HeroBody[]> {
	const {maker, picture} = await loadPeopleFiles();
	const pace = createPacer();
	const bodies: HeroBody[] = [];

	for (const {seed, sex, age} of family) {
		const model = await loadModelHero({seed, sex, age}).catch((): HeroBody => null);

		if (model) {
			bodies.push(model);
			continue;
		}

		const {mesh, bones, tall} = maker.make(seed, {level: Level, sex, age});

		bodies.push({mesh, bones, tall, picture});
		await pace();
	}

	return bodies;
}

/** In the outfit of `characters.ts`; as they are when the library cannot give it */
async function dressHero<T extends HeroBody & {weight?: number}>(body: T, gear?: Gear): Promise<T> {
	try {
		const {person, bitmaps: [picture, relief, surface]} = await openPerson(characters.outfit, PictureSize);
		const [mesh, ...farther] = person.levels.map(level => fitOutfit(
			gear ? colorOutfit(level, gear) : level, person.bones, body.bones, body.weight ?? 0
		));
		const cover = (source: PartmoorPerson['mesh']): PartmoorPerson['mesh'] => coverBody(source, body.bones);

		return {...body, mesh: cover(body.mesh), farther: body.farther?.map(cover), outfit: {mesh, farther, picture, relief, surface}};
	} catch (e) {
		console.warn('The player keeps their own clothes', e);

		return body;
	}
}

/** The player with their bones. A game from before one could choose keeps the model of `characters.ts` */
export async function loadHeroBody(who: Who | null): Promise<HeroBody & {age?: number; weight?: number}> {
	return dressHero(await loadBareHero(who), who?.gear);
}

async function loadBareHero(who: Who | null): Promise<HeroBody & {age?: number; weight?: number}> {
	try {
		const model = await loadModelHero(who ?? FirstWho);

		if (model) {
			return model;
		}
	} catch (e) {
		console.error('The player keeps the simpler body', e);
	}

	if (who) {
		const {person, picture} = await makeHero(who);
		const {mesh, bones, tall, weight} = person;

		return {mesh, bones, tall, weight, picture};
	}

	const {mesh, bones, picture} = readCharacter(await ModelLibrary.loadRemote(characters.hero));

	return {mesh, bones, picture: await createImageBitmap(new Blob([picture.bytes], {type: picture.type}), {premultiplyAlpha: 'none'})};
}
