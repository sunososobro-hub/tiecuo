import '../../../../partmoor/people.js';
import '../../../../partmoor/motion.js';
import {bakePose, readMotions} from "./bakePeople";
import readCharacter from "./readCharacter";
import characters from "./characters";
import ModelLibrary from "../ModelLibrary";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const Data = 'styles/taiwan/realistic/characters/people/';
const Clips = 'styles/modern/realistic/characters/people_clips.glb';
/** Walking and standing with both hands free */
const Moves = 'styles/modern/realistic/characters/people_moves.glb';
/** Bite, cut, scratch and bandage on one picture (`armWear.ts`) */
const Wounds = 'base/textures/skin/wounds.webp';
// Named by its commit: these files came into the library after some of the versions the game was pinned to
const DataRef = '07ba0bdea99a834b12b1ba5215f471ae7b04aafa';
/** How many different people there are on the street */
const Looks = 16;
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

export interface HeroBody {
	mesh: PartmoorPerson['mesh'];
	bones: PartmoorPerson['bones'];
	picture: ImageBitmap;
}

export interface PeopleBodies {
	models: PersonBody[];
	picture: ImageBitmap;
	/** Wounds and bandages; null when the library does not have them */
	wounds?: ImageBitmap;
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

/** Turned about the line through the shoulders; negative swings a hanging arm forward */
const pitch = (angle: number): number[] => [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];

/** A step of the living made into one of the dead */
const shambling = (tracks: Map<string, number[]>): Map<string, number[]> => new Map([
	...tracks,
	['Chest.rotation', pitch(0.28)],
	['Head.rotation', pitch(0.15)],
	['UpperArm.L.rotation', pitch(-1.25)],
	['UpperArm.R.rotation', pitch(-1.05)],
	['Forearm.L.rotation', pitch(-0.2)],
	['Forearm.R.rotation', pitch(-0.35)]
]);

export interface PeopleFiles {
	maker: ReturnType<typeof Partmoor.createPeople>;
	/** The one picture everybody's skin, hair and clothes are on */
	picture: ImageBitmap;
}

let files: Promise<PeopleFiles> = null;

/** What people are made from: downloaded once, for those on foot and those on scooters */
export function loadPeopleFiles(): Promise<PeopleFiles> {
	if (!files) {
		files = fetchPeopleFiles();
		files.catch(() => files = null);
	}

	return files;
}

async function fetchPeopleFiles(): Promise<PeopleFiles> {
	const [male, female, webp] = await Promise.all(
		['male.bin', 'female.bin', 'people.webp'].map(name => ModelLibrary.loadRemote(Data + name, DataRef))
	);

	return {
		maker: Partmoor.createPeople({male, female}),
		picture: await createImageBitmap(new Blob([webp], {type: 'image/webp'}), {premultiplyAlpha: 'none'})
	};
}

async function loadWounds(): Promise<ImageBitmap | null> {
	try {
		const file = await ModelLibrary.loadNewest(Wounds);

		return await createImageBitmap(new Blob([file], {type: 'image/webp'}), {premultiplyAlpha: 'none'});
	} catch (e) {
		console.warn('Wounds can only be read about, not seen', e);

		return null;
	}
}

/** For the new engine: the bodies as they are, and the motions. Nothing is worked out beforehand */
export async function loadBodies(): Promise<PeopleBodies> {
	const [{maker, picture}, wounds, clips, moves] = await Promise.all([
		loadPeopleFiles(),
		loadWounds(),
		ModelLibrary.loadRemote(Clips),
		// younger than the pinned commit; without it people walk as in the old clips
		ModelLibrary.loadNewest(Moves).catch((e): ArrayBuffer => {
			console.warn('People keep their old way of walking', e);

			return null;
		})
	]);
	const models: PersonBody[] = [];

	for (let seed = 0; seed < Looks; seed++) {
		const {mesh, bones, tall, sex, age} = maker.make(seed, {level: Level});

		models.push({mesh, bones, tall, sex, age, gloved: glove(mesh)});
		await new Promise(resolve => setTimeout(resolve));

		const {mesh: sleeved} = maker.make(seed, {level: Level, sleeves: true});

		models[seed].sleeved = {mesh: sleeved, gloved: glove(sleeved)};
		await new Promise(resolve => setTimeout(resolve));
	}

	return {models, picture, wounds, motions: {...Partmoor.readMotions(clips), ...(moves ? Partmoor.readMotions(moves) : {})}};
}

/** People come only from the model library (R2 behind a CDN). Without it the streets stay empty. For the old engine, which draws only still meshes */
export default async function loadPeople(): Promise<People> {
	const [{maker, picture}, clips] = await Promise.all([loadPeopleFiles(), ModelLibrary.loadRemote(Clips)]);
	const motions = readMotions(clips, Frames);
	const models: PersonModels[] = [];

	for (let seed = 0; seed < Looks; seed++) {
		const person = maker.make(seed, {level: Level});
		const {indices, uv, color} = person.mesh;
		const boundingBox = new AABB3D(new Vec3(-1, 0, -1), new Vec3(1, 2, 1));
		const build = (frames: Map<string, number[]>[]): ModelSourceBuffers[] => frames.map(tracks => (
			{...bakePose(person, tracks), uv, color, indices, boundingBox}
		));
		const shamble = seed < DeadLooks ? build(motions.Walk.map(shambling)) : undefined;

		models.push({Walk: build(motions.Walk), Idle: build(motions.Idle), Shamble: shamble, gloved: glove(person.mesh), tall: person.tall, sex: person.sex, age: person.age});
		// one person per turn, so the picture keeps moving
		await new Promise(resolve => setTimeout(resolve));
	}

	return {models, picture};
}

/** The player's model with its bones, for the new engine */
export async function loadHeroBody(): Promise<HeroBody> {
	const {mesh, bones, picture} = readCharacter(await ModelLibrary.loadNewest(characters.hero));

	return {mesh, bones, picture: await createImageBitmap(new Blob([picture.bytes], {type: picture.type}), {premultiplyAlpha: 'none'})};
}

/** The player's model (`characters.ts`). Taken from the newest list of the library: a changed model needs no other change */
export async function loadHero(): Promise<Hero> {
	const [model, clips] = await Promise.all([ModelLibrary.loadNewest(characters.hero), ModelLibrary.loadRemote(Clips)]);
	const {mesh, bones, picture} = readCharacter(model);
	const motions = readMotions(clips, Frames);
	const boundingBox = new AABB3D(new Vec3(-1, 0, -1), new Vec3(1, 2, 1));
	const person: PartmoorPerson = {sex: 'male', tall: 1, mesh, bones};
	const build = async (frames: Map<string, number[]>[]): Promise<ModelSourceBuffers[]> => {
		const out: ModelSourceBuffers[] = [];

		for (const tracks of frames) {
			out.push({...bakePose(person, tracks), uv: mesh.uv, color: mesh.color, indices: mesh.indices, boundingBox});
			// many points: a turn every few still pictures, so the map keeps moving and the player does not stay a passer-by for long
			if (out.length % 4 === 0) {
				await new Promise(resolve => setTimeout(resolve));
			}
		}

		return out;
	};

	return {
		Walk: await build(motions.Walk),
		Idle: await build(motions.Idle),
		picture: await createImageBitmap(new Blob([picture.bytes], {type: picture.type}), {premultiplyAlpha: 'none'})
	};
}
