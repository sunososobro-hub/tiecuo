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

/** Everybody made by meshmoor's `tools/people` (#322). Dyes and heights give each of them many faces in a crowd */
export const Heroes: ModelPerson[] = [
	person('survivor_young_man', 'male', 'young')
];
