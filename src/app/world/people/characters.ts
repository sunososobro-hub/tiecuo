/**
 * Which model each named character is, by its path in the model library. To give one a new look, change its line here (#265)
 */
export default {
	/** What the chosen person wears, over any body (#429, meshmoor tools/people/outfit.py) */
	outfit: 'styles/taiwan/realistic/characters/outfits/raincoat_rider.glb',
	/** The robe of the monks of the island of the scenery mode, over any body (#1194, meshmoor tools/people/robe.py) */
	robe: 'styles/taiwan/realistic/characters/outfits/monk_robe.glb',
	/** The player of a game from before one could choose, when no model fits: any skinned GLB with the bones of `people_clips.glb` and one picture inside */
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
	/** Each look of this model has a face of its own (#1019). Only the uncle so far */
	hasFaces?: boolean;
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

/** New clothes, face, hair and beard, and costs about as much as the first one did (#1002, #1008) */
const Uncle: ModelPerson = {...person('uncle_v4', 'male', 'middle'), isWet: true};
/** The uncle until #1008 */
const UncleV1 = person('uncle', 'male', 'middle');
const UncleV2: ModelPerson = {...person('uncle_v2', 'male', 'middle'), isWet: true, pixels: 2048};
/** The same clothes, a new face, hair and beard (#996); `Uncle` is the lighter copy of it */
const UncleV3: ModelPerson = {...person('uncle_v3', 'male', 'middle'), isWet: true, pixels: 2048};

/**
 * `?uncle=` in the address: everybody is the uncle, before and after by turns, to compare. Nobody else sees the old ones.
 * `v2`: the first clothes and the new ones (#984). `v3`: the new clothes with the old head and with the new one (#996).
 * `v4`: the uncle of now, the heavier one he was made of and the first (#1002)
 */
const Compared: Record<string, ModelPerson[]> = {v2: [UncleV2, UncleV1], v3: [UncleV3, UncleV2], v4: [Uncle, UncleV3, UncleV1]};
const comparing = typeof location !== 'undefined' && Compared[new URLSearchParams(location.search).get('uncle') ?? ''];

/** Whom one meets, in short sleeves. The first few are also the dead: beside each lies `<name>_dead.webp` */
export const Neighbours: ModelPerson[] = comparing ? Array.from({length: 8}, (_, i) => comparing[i % comparing.length]) : [
	{...Uncle, hasFaces: true},
	{...person('office_woman_v3', 'female', 'young'), isWet: true},
	{...person('worker_v3', 'male', 'middle'), isWet: true},
	{...person('auntie_v3', 'female', 'middle'), isWet: true},
	{...person('student_man_v3', 'male', 'young'), isWet: true},
	{...person('grandpa_v3', 'male', 'old'), isWet: true},
	person('shopkeeper_v3', 'female', 'middle'),
	person('grandma_v3', 'female', 'old')
];

export const deadPictureOf = ({path}: ModelPerson): string => path.replace('.glb', '_dead.webp');
/** Creases and shine of the dead, when they have their own */
export const deadSurfacesOf = ({path, isWet}: ModelPerson): string[] => isWet ? ['_dead_normal.webp', '_dead_orm.webp'].map(end => path.replace('.glb', end)) : [];
