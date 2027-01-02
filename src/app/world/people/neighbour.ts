import {SickColor, SickTint} from "~/lib/game/dead";
import {ModelPerson} from "./characters";
import giveFace from "./faces";
import {PersonBody} from "./PeopleLoader";
import {join, paint, Person, pickDyes} from "./readPerson";

/** Nobody is exactly as tall as the next one who has the same body */
const Taller = 0.035;
/** Blue rubber: what the colour of the hands is multiplied by, linear */
const Glove = [0.08, 0.42, 1.5];
/** 0 young, 1 old: the middle of each band, for the names (#286) */
const Ages = {young: 0.2, middle: 0.5, old: 0.85};

export interface Opened {
	person: Person;
	/** Colour, normals, occlusion/roughness */
	bitmaps: ImageBitmap[];
}

/** What is seen of somebody in a long robe (#1194) */
const Bare = ['head', 'eye', 'lash', 'arm', 'hand', 'shoe', 'sole'];

/** Only some of the pieces of a body */
function keep(mesh: PartmoorPerson['mesh'], parts: Record<string, [number, number]>, names: string[]): PartmoorPerson['mesh'] {
	const ranges = names.map(name => parts[name]).filter(Boolean);
	const isKept = (v: number): boolean => ranges.some(([from, to]) => v >= from && v < to);
	const indices: number[] = [];

	for (let i = 0; i < mesh.indices.length; i += 3) {
		if (isKept(mesh.indices[i])) {
			indices.push(mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]);
		}
	}

	return {...mesh, indices: new Uint32Array(indices)};
}

/**
 * One of the neighbours: a body with the clothes in colours of their own, and what it looks like masked, in long sleeves or dead
 * @param deadSurfaces normals and occlusion/roughness of the dead, when blood on them is thick and wet (#984)
 * @param face which face on this body (#1019); 0 is the one it was made with
 */
export default function createNeighbour({person, bitmaps}: Opened, dead: ImageBitmap | null, {sex, age}: Pick<ModelPerson, 'sex' | 'age'>, seed: number, deadSurfaces: ImageBitmap[] = [], face: number = 0): PersonBody {
	const dyes = pickDyes(person, seed);
	const own = giveFace(person, face);
	const levels = own?.levels ?? person.levels;
	const [near, ...farther] = levels.map((level, i) => paint(level, person.parts[i], dyes));
	const [picture, relief, surface] = bitmaps;
	const {sleeves} = person.extras;
	const mask = own?.mask ?? person.extras.mask;

	return {
		mesh: near,
		bones: person.bones,
		tall: 1 + ((seed * 0.618) % 1 - 0.5) * 2 * Taller,
		sex,
		age: Ages[age],
		gloved: null,
		face: own ? {asMade: person.levels[0], bend: own.bend} : undefined,
		undress: (isBald): ReturnType<PersonBody['dress']> => {
			const [mesh, ...others] = levels.map((level, i) => keep(level, person.parts[i], isBald ? Bare : [...Bare, 'hair']));

			return {mesh, farther: others, picture, relief, surface};
		},
		dress: (clothes): ReturnType<PersonBody['dress']> => {
			if (clothes.startsWith('dead')) {
				// the same body is not the same person twice (#406): every tint of the dead has clothes of its own
				const tint = Number(clothes.slice(5));
				const isSick = tint === SickTint;
				const colours = tint && !isSick ? pickDyes(person, `${seed} ${tint}`) : dyes;
				const [mesh, ...others] = levels.map((level, i) => {
					const painted = paint(level, person.parts[i], colours);

					return isSick && painted.color ? {...painted, color: painted.color.map((value, at) => value * SickColor[at % 3])} : painted;
				});

				return {mesh, farther: others, picture: dead ?? picture, relief: deadSurfaces[0] ?? relief, surface: deadSurfaces[1] ?? surface};
			}

			const isCareful = clothes.startsWith('careful');
			const isSleeved = clothes.endsWith(' sleeved') && Boolean(sleeves);
			const added = [
				...(isCareful && mask ? [mask] : []),
				...(isSleeved ? [paint(sleeves, {tee: [0, sleeves.position.length / 3]}, dyes)] : [])
			];
			// from afar the sleeves still show, the hands are too small to matter
			const dressed = (mesh: PartmoorPerson['mesh'], level: number): PartmoorPerson['mesh'] => {
				const gloved = isCareful ? paint(mesh, person.parts[level], {hand: Glove}) : mesh;

				return added.length > 0 ? join([gloved, ...added]) : gloved;
			};
			const [mesh, ...others] = [near, ...farther].map(dressed);

			return {mesh, farther: others, picture, relief, surface};
		}
	};
}
