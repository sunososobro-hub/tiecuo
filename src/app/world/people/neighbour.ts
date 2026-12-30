import {SickColor, SickTint} from "~/lib/game/dead";
import {ModelPerson} from "./characters";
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

/**
 * One of the neighbours: a body with the clothes in colours of their own, and what it looks like masked, in long sleeves or dead
 * @param deadSurfaces normals and occlusion/roughness of the dead, when blood on them is thick and wet (#984)
 */
export default function createNeighbour({person, bitmaps}: Opened, dead: ImageBitmap | null, {sex, age}: Pick<ModelPerson, 'sex' | 'age'>, seed: number, deadSurfaces: ImageBitmap[] = []): PersonBody {
	const dyes = pickDyes(person, seed);
	const [near, ...farther] = person.levels.map((level, i) => paint(level, person.parts[i], dyes));
	const [picture, relief, surface] = bitmaps;
	const {mask, sleeves} = person.extras;

	return {
		mesh: near,
		bones: person.bones,
		tall: 1 + ((seed * 0.618) % 1 - 0.5) * 2 * Taller,
		sex,
		age: Ages[age],
		gloved: null,
		dress: (clothes): ReturnType<PersonBody['dress']> => {
			if (clothes.startsWith('dead')) {
				// the same body is not the same person twice (#406): every tint of the dead has clothes of its own
				const tint = Number(clothes.slice(5));
				const isSick = tint === SickTint;
				const own = tint && !isSick ? pickDyes(person, `${seed} ${tint}`) : dyes;
				const [mesh, ...others] = person.levels.map((level, i) => {
					const painted = paint(level, person.parts[i], own);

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
