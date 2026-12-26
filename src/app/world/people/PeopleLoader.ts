import '../../../../partmoor/people.js';
import {bakePose, PosedMesh, readMotions} from "./bakePeople";
import readCharacter from "./readCharacter";
import characters from "./characters";
import ModelLibrary from "../ModelLibrary";
import {ModelSourceBuffers} from "~/app/objects/models/ModelManager";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";

const Data = 'styles/taiwan/realistic/characters/people/';
const Clips = 'styles/modern/realistic/characters/people_clips.glb';
// Named by its commit: these files came into the library after some of the versions the game was pinned to
const DataRef = '07ba0bdea99a834b12b1ba5215f471ae7b04aafa';
/** How many different people there are on the street */
const Looks = 16;
const Level = 1;
/** How many of the looks can be seen as the dead: each takes its own still pictures */
export const DeadLooks = 6;
export const Frames = {Walk: 20, Idle: 8};
const FallFrames = 7;

export interface PersonModels {
	Walk: ModelSourceBuffers[];
	Idle: ModelSourceBuffers[];
	/** The walk of the dead (#4): arms out, bent forward. Only the first few looks have it */
	Shamble?: ModelSourceBuffers[];
	/** Going down over backwards, the last one flat on the ground (#37). As many looks as the dead have */
	Fall?: ModelSourceBuffers[];
	/** The colors with gloves on, for the careful ones (#24) */
	gloved: Float32Array;
	/** Height compared with the data's 1.70 m */
	tall: number;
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

/** The arms fly up and drop beside the body, the knees give: `k` from 0, standing, to 1, down */
const falling = (tracks: Map<string, number[]>, k: number): Map<string, number[]> => {
	const spread = (angle: number): number[] => [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];
	const bend = Math.sin(k * Math.PI) * 0.5;

	return new Map([
		...tracks,
		['Chest.rotation', pitch(0.28 * (1 - k) - 0.06 * k)],
		['Head.rotation', pitch(0.15 - 0.4 * bend)],
		['UpperArm.L.rotation', k < 0.6 ? pitch(-1.25 * (1 - k)) : spread(0.55 * k)],
		['UpperArm.R.rotation', k < 0.6 ? pitch(-1.05 * (1 - k)) : spread(-0.3 * k)],
		['Forearm.L.rotation', pitch(-0.25)],
		['Forearm.R.rotation', pitch(-0.5)],
		['Thigh.L.rotation', pitch(-bend - 0.12 * k)],
		['Shin.L.rotation', pitch(bend * 1.6 + 0.2 * k)]
	]);
};

/** How thick the body is behind the heels: a lying one rests on its back, not in the ground. Metres */
const BackDepth = 0.13;

/** Turned over backwards about the heels, the head away from where it looks */
function topple(pose: PosedMesh, angle: number): PosedMesh {
	const [c, s] = [Math.cos(angle), Math.sin(angle)];
	const turn = (values: Float32Array, lift: number): Float32Array => {
		const out = values.slice();

		for (let i = 0; i < values.length; i += 3) {
			out[i + 1] = values[i + 1] * c + values[i + 2] * s + lift;
			out[i + 2] = values[i + 2] * c - values[i + 1] * s;
		}

		return out;
	};

	return {position: turn(pose.position, BackDepth * s), normal: turn(pose.normal, 0)};
}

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

/** People come only from the model library (R2 behind a CDN). Without it the streets stay empty */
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

		const fall = seed < DeadLooks ? Array.from({length: FallFrames}, (_, i) => {
			const k = (i + 1) / FallFrames;

			return {
				...topple(bakePose(person, falling(motions.Idle[0], k)), k * Math.PI / 2), uv, color, indices,
				boundingBox: new AABB3D(new Vec3(-2, -1, -2), new Vec3(2, 2, 2))
			};
		}) : undefined;

		models.push({Fall: fall, Walk: build(motions.Walk), Idle: build(motions.Idle), Shamble: shamble, gloved: glove(person.mesh), tall: person.tall});
		// one person per turn, so the picture keeps moving
		await new Promise(resolve => setTimeout(resolve));
	}

	return {models, picture};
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
