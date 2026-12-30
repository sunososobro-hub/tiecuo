import Config from "~/app/Config";

/**
 * Which model each named character is, by its path in the model library. To give one a new look, change its line here (#265)
 */
export default {
	/** What the chosen person wears, over any body (#429, meshmoor tools/people/outfit.py) */
	outfit: 'styles/taiwan/realistic/characters/outfits/raincoat_rider.glb',
	/** The player in the old engine, and until their own body has come: any skinned GLB with the bones of `people_clips.glb` and one picture inside */
	hero: 'styles/taiwan/realistic/characters/people/survivor_man.glb'
};

const Folder = 'styles/taiwan/realistic/characters/people/';

export interface ModelPerson {
	path: string;
	sex: 'male' | 'female';
	age: 'young' | 'middle' | 'old';
	/** Dead, the clothes also have creases and shine of their own: `<name>_dead_normal.webp`, `<name>_dead_orm.webp` (#984) */
	isWet?: boolean;
	/** Pixels of the pictures on a computer, when more than for the others. Phones take the same as ever */
	pixels?: number;
}

const person = (name: string, sex: ModelPerson['sex'], age: ModelPerson['age']): ModelPerson => ({path: `${Folder}${name}.glb`, sex, age});

/** Whom one can be: made by meshmoor's `tools/people` (#322). More of the same sex and age just get a line more */
export const Heroes: ModelPerson[] = [
	person('survivor_young_man', 'male', 'young'),
	person('survivor_young_woman', 'female', 'young'),
	person('survivor_middle_man', 'male', 'middle'),
	person('survivor_middle_woman', 'female', 'middle'),
	person('survivor_old_man', 'male', 'old'),
	person('survivor_old_woman', 'female', 'old')
];

const Uncle = person('uncle', 'male', 'middle');
const UncleV2: ModelPerson = {...person('uncle_v2', 'male', 'middle'), isWet: true, pixels: 2048};

/** `?uncle=v1` or `?uncle=v2`: everybody is the uncle, all in his clothes of now or all in the new ones, to compare the same scene (#984). Previews only: the live site never looks */
const compared = !Config.LibraryIsPinned && {v1: Uncle, v2: UncleV2}[new URLSearchParams(globalThis.location?.search).get('uncle')];

/** Whom one meets, in short sleeves. The first few are also the dead: beside each lies `<name>_dead.webp` */
export const Neighbours: ModelPerson[] = compared ? Array<ModelPerson>(8).fill(compared) : [
	Uncle,
	person('office_woman', 'female', 'young'),
	person('worker', 'male', 'middle'),
	person('auntie', 'female', 'middle'),
	person('student_man', 'male', 'young'),
	person('grandpa', 'male', 'old'),
	person('shopkeeper', 'female', 'middle'),
	person('grandma', 'female', 'old')
];

export const deadPictureOf = ({path}: ModelPerson): string => path.replace('.glb', '_dead.webp');
/** Creases and shine of the dead, when they have their own */
export const deadSurfacesOf = ({path, isWet}: ModelPerson): string[] => isWet ? ['_dead_normal.webp', '_dead_orm.webp'].map(end => path.replace('.glb', end)) : [];
