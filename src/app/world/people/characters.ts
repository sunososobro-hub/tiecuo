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
/** The same clothes, a new face, hair and beard (#996) */
const UncleV3: ModelPerson = {...person('uncle_v3', 'male', 'middle'), isWet: true, pixels: 2048};
/** Looks like the one before and costs about as much as the first: pictures of 1024, like everybody's (#1002) */
const UncleV4: ModelPerson = {...person('uncle_v4', 'male', 'middle'), isWet: true};

/**
 * `?uncle=` in the address: everybody is the uncle, before and after by turns, to compare. Nobody else sees the new ones.
 * `v2`: the clothes of now and the new ones (#984). `v3`: the new clothes with the old head and with the new one (#996).
 * `v4`: the lighter one, the one it was made of and the uncle of now (#1002)
 */
const Compared: Record<string, ModelPerson[]> = {v2: [UncleV2, Uncle], v3: [UncleV3, UncleV2], v4: [UncleV4, UncleV3, Uncle]};
const comparing = typeof location !== 'undefined' && Compared[new URLSearchParams(location.search).get('uncle') ?? ''];

/** `?people=v2`: everybody else in their new clothes too, in the same order (#984). Previews only: the live site never looks */
const isUpgraded = !Config.LibraryIsPinned && new URLSearchParams(globalThis.location?.search).get('people') === 'v2';
const upgraded = (kind: ModelPerson, i: number): ModelPerson => (
	// the first six are also seen dead, with blood of their own
	{...person(`${kind.path.slice(Folder.length, -'.glb'.length)}_v2`, kind.sex, kind.age), isWet: i < 6, pixels: 2048}
);

/** Whom one meets, in short sleeves. The first few are also the dead: beside each lies `<name>_dead.webp` */
const Usual: ModelPerson[] = comparing ? Array.from({length: 8}, (_, i) => comparing[i % comparing.length]) : [
	Uncle,
	person('office_woman', 'female', 'young'),
	person('worker', 'male', 'middle'),
	person('auntie', 'female', 'middle'),
	person('student_man', 'male', 'young'),
	person('grandpa', 'male', 'old'),
	person('shopkeeper', 'female', 'middle'),
	person('grandma', 'female', 'old')
];

export const Neighbours: ModelPerson[] = isUpgraded ? Usual.map(upgraded) : Usual;

export const deadPictureOf = ({path}: ModelPerson): string => path.replace('.glb', '_dead.webp');
/** Creases and shine of the dead, when they have their own */
export const deadSurfacesOf = ({path, isWet}: ModelPerson): string[] => isWet ? ['_dead_normal.webp', '_dead_orm.webp'].map(end => path.replace('.glb', end)) : [];
