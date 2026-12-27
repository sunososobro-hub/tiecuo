import '../../../../partmoor/people.js';
import '../../../../partmoor/motion.js';
import '../../../../partmoor/actions/stills.js';
import readCharacter from "./readCharacter";
import characters, {Heroes} from "./characters";
import readPerson, {dye, Person} from "./readPerson";
import {coverBody, fitOutfit} from "./outfit";
import {Who} from "../../../lib/game/who";
import ModelLibrary from "../ModelLibrary";
import createPacer from "../pacer";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const Data = 'styles/taiwan/realistic/characters/people/';
const Clips = 'styles/modern/realistic/characters/people_clips.glb';
/** Walking and standing with both hands free */
const Moves = 'styles/modern/realistic/characters/people_moves.glb';
/** Bite, cut, scratch and bandage on one picture (`armWear.ts`) */
const Wounds = 'base/textures/skin/wounds.webp';
/** The same picture with masks / dead skin, made by meshmoor tools/people/skins.py (#330) */
const Masked = Data + 'people_masked.webp';
const Dead = Data + 'people_dead.webp';
/** How many different people there are on the street */
const Looks = 16;
/** The one frightening sample of the dead (#497): a person of the library with its own dead picture (meshmoor tools/people/zombie.py) */
const Sample = {path: Data + 'worker.glb', picture: Data + 'worker_zombie.webp'};
const Level = 1;
/** How many of the looks can be seen as the dead: each takes its own still pictures */
export const DeadLooks = 6;
export const Frames = {Walk: 20, Idle: 8};

export interface PersonModels {
	Walk: ModelSourceBuffers[];
	Idle: ModelSourceBuffers[];
	/** The walk of the dead (#4): arms out, bent forward. Only the first few looks have it */
	Shamble?: ModelSourceBuffers[];
	/** The colors with gloves on, for the careful ones (#24) */
	gloved: Float32Array;
	/** Height compared with the data's 1.70 m */
	tall: number;
	sex: PartmoorPerson['sex'];
	/** 0 young, 1 old */
	age: number;
}

/** A character with a model and a picture of its own, at its own height */
export interface Hero {
	Walk: ModelSourceBuffers[];
	Idle: ModelSourceBuffers[];
	picture: ImageBitmap;
	tall: number;
}

export interface People {
	models: PersonModels[];
	/** The one picture everybody's skin, hair and clothes are on */
	picture: ImageBitmap;
}

/** A body with its bones, for the new engine */
export interface PersonBody {
	mesh: PartmoorPerson['mesh'];
	bones: PartmoorPerson['bones'];
	gloved: Float32Array;
	tall: number;
	sex: PartmoorPerson['sex'];
	/** 0 young, 1 old */
	age: number;
	/** The same person in long sleeves (#286) */
	sleeved?: Pick<PersonBody, 'mesh' | 'gloved'>;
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
	motions: Record<string, PartmoorMotionClip>;
	/** The sample of the dead; undefined while the library does not have its picture */
	zombie?: HeroBody;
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

async function loadWounds(): Promise<ImageBitmap | null> {
	try {
		const file = await ModelLibrary.loadRemote(Wounds);

		return await createImageBitmap(new Blob([file], {type: 'image/webp'}), {premultiplyAlpha: 'none'});
	} catch (e) {
		console.warn('Wounds can only be read about, not seen', e);

		return null;
	}
}

/** For the new engine: the bodies as they are, and the motions. Nothing is worked out beforehand */
export async function loadBodies(): Promise<PeopleBodies> {
	const [{maker, picture}, wounds, motions] = await Promise.all([loadPeopleFiles(), loadWounds(), loadMotions()]);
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

	return {models, picture, wounds, motions, zombie: await loadZombie()};
}

async function loadZombie(): Promise<HeroBody | undefined> {
	try {
		const [{person, bitmaps: [, relief, surface]}, file] = await Promise.all([
			openPerson(Sample.path, PictureSize), ModelLibrary.loadRemote(Sample.picture, true)
		]);
		const picture = await createImageBitmap(new Blob([file], {type: 'image/webp'}), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'});
		// the pale one of its shirts, so that the blood on it can be seen from afar
		const [mesh, ...farther] = person.levels.slice(0, 3).map((level, i) => {
			const color = level.color.slice();
			const [from, to] = person.parts[i].tee ?? [0, 0];

			for (let v = from; v < to; v++) {
				person.dyes.tee[1].forEach((share, k) => color[v * 3 + k] *= share);
			}

			return {...level, color};
		});

		return {mesh, farther, bones: person.bones, picture, relief, surface, tall: 1};
	} catch (e) {
		console.warn(`No ${Sample.picture} in the model library yet, the dead look as before`, e);

		return undefined;
	}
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

/** People come only from the model library (R2 behind a CDN). Without it the streets stay empty. For the old engine, which draws only still meshes */
export default async function loadPeople(): Promise<People> {
	const [{maker, picture}, clips] = await Promise.all([loadPeopleFiles(), ModelLibrary.loadRemote(Clips)]);
	const motions = Partmoor.readStills(clips, Frames);
	const models: PersonModels[] = [];

	for (let seed = 0; seed < Looks; seed++) {
		const person = maker.make(seed, {level: Level});
		const {indices, uv, color} = person.mesh;
		const boundingBox = new AABB3D(new Vec3(-1, 0, -1), new Vec3(1, 2, 1));
		const build = (frames: Map<string, number[]>[]): ModelSourceBuffers[] => frames.map(tracks => (
			{...Partmoor.bakePose(person, tracks), uv, color, indices, boundingBox}
		));
		const shamble = seed < DeadLooks ? build(motions.Walk.map(tracks => Partmoor.shambleTracks(tracks))) : undefined;

		models.push({Walk: build(motions.Walk), Idle: build(motions.Idle), Shamble: shamble, gloved: glove(person.mesh), tall: person.tall, sex: person.sex, age: person.age});
		// one person per turn, so the picture keeps moving
		await new Promise(resolve => setTimeout(resolve));
	}

	return {models, picture};
}

/** The chosen person, close up and dressed for trouble: the same on the page where they are chosen and in the game */
async function makeHero(who: Who): Promise<{person: PartmoorPerson; picture: ImageBitmap}> {
	const {maker, picture} = await loadPeopleFiles();

	return {person: maker.make(who.seed, {level: 0, sex: who.sex, age: who.age, outfit: 'jacket'}), picture};
}

/** Phones have less room for pictures */
const PictureSize = globalThis.matchMedia?.('(pointer: coarse)').matches ? 1024 : 2048;

/** Opens the pictures of a person of #322, no larger than `size` */
function openPictures({pictures}: Person, size: number): Promise<ImageBitmap[]> {
	return Promise.all(pictures.map(async (blob, i) => {
		const options: ImageBitmapOptions = {premultiplyAlpha: 'none', colorSpaceConversion: 'none'};
		const bitmap = await createImageBitmap(blob, options);
		// the third is half as large as it is
		const most = i === 2 ? size / 2 : size;

		if (bitmap.width <= most) {
			return bitmap;
		}

		const smaller = await createImageBitmap(bitmap, {...options, resizeWidth: most, resizeHeight: most, resizeQuality: 'high'});
		bitmap.close();

		return smaller;
	}));
}

const opened: Map<string, Promise<{person: Person; bitmaps: ImageBitmap[]}>> = new Map();

/** Each file once, however often somebody chooses anew */
function openPerson(path: string, size: number): Promise<{person: Person; bitmaps: ImageBitmap[]}> {
	if (!opened.has(path)) {
		const coming = ModelLibrary.loadRemote(path).then(async file => {
			const person = readPerson(file);

			return {person, bitmaps: await openPictures(person, size)};
		});

		coming.catch(() => opened.delete(path));
		opened.set(path, coming);
	}

	return opened.get(path);
}

/** One of the models that fits, always the same for the same person, in clothes of their own colours */
async function loadModelHero({seed, sex, age}: Pick<Who, 'seed' | 'sex' | 'age'>): Promise<HeroBody | null> {
	const fitting = Heroes.filter(hero => hero.sex === sex && hero.age === age);

	if (fitting.length === 0) {
		return null;
	}

	const {person, bitmaps: [picture, relief, surface]} = await openPerson(fitting[seed % fitting.length].path, PictureSize);
	const colors = dye(person, seed);
	const [mesh, ...farther] = person.levels.map((level, i) => ({...level, color: colors[i]}));

	return {mesh, farther, bones: person.bones, picture, relief, surface, tall: 1, height: person.height};
}

/** Whoever has set out before one could choose */
const FirstWho: Who = {seed: 0, sex: 'male', age: 'young', county: ''};

/** Those who live with the player (#292), for the new engine */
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
async function dressHero<T extends HeroBody & {weight?: number}>(body: T): Promise<T> {
	try {
		const {person, bitmaps: [picture, relief, surface]} = await openPerson(characters.outfit, PictureSize);
		const [mesh, ...farther] = person.levels.map(level => fitOutfit(level, person.bones, body.bones, body.weight ?? 0));
		const cover = (source: PartmoorPerson['mesh']): PartmoorPerson['mesh'] => coverBody(source, body.bones);

		return {...body, mesh: cover(body.mesh), farther: body.farther?.map(cover), outfit: {mesh, farther, picture, relief, surface}};
	} catch (e) {
		console.warn('The player keeps their own clothes', e);

		return body;
	}
}

/** The player with their bones, for the new engine. A game from before one could choose keeps the model of `characters.ts` */
export async function loadHeroBody(who: Who | null): Promise<HeroBody & {age?: number; weight?: number}> {
	return dressHero(await loadBareHero(who));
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

/** The player's still pictures, for the old engine */
export async function loadHero(who: Who | null): Promise<Hero> {
	const clips = await ModelLibrary.loadRemote(Clips);
	let person: PartmoorPerson;
	let picture: ImageBitmap;

	if (who) {
		({person, picture} = await makeHero(who));
	} else {
		const model = readCharacter(await ModelLibrary.loadRemote(characters.hero));

		person = {sex: 'male', tall: 1, mesh: model.mesh, bones: model.bones};
		picture = await createImageBitmap(new Blob([model.picture.bytes], {type: model.picture.type}), {premultiplyAlpha: 'none'});
	}

	const {mesh} = person;
	const motions = Partmoor.readStills(clips, Frames);
	const boundingBox = new AABB3D(new Vec3(-1, 0, -1), new Vec3(1, 2, 1));
	const build = async (frames: Map<string, number[]>[]): Promise<ModelSourceBuffers[]> => {
		const out: ModelSourceBuffers[] = [];

		for (const tracks of frames) {
			out.push({...Partmoor.bakePose(person, tracks), uv: mesh.uv, color: mesh.color, indices: mesh.indices, boundingBox});
			// many points: a turn every few still pictures, so the map keeps moving and the player does not stay a passer-by for long
			if (out.length % 4 === 0) {
				await new Promise(resolve => setTimeout(resolve));
			}
		}

		return out;
	};

	return {Walk: await build(motions.Walk), Idle: await build(motions.Idle), picture, tall: person.tall};
}
