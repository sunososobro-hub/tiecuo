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

/** Whom one meets, in short sleeves. The first few are also the dead: beside each lies `<name>_dead.webp` */
export const Neighbours: ModelPerson[] = [
	person('uncle', 'male', 'middle'),
	person('office_woman', 'female', 'young'),
	person('worker', 'male', 'middle'),
	person('auntie', 'female', 'middle'),
	person('student_man', 'male', 'young'),
	person('grandpa', 'male', 'old'),
	person('shopkeeper', 'female', 'middle'),
	person('grandma', 'female', 'old')
];

export const deadPictureOf = ({path}: ModelPerson): string => path.replace('.glb', '_dead.webp');
