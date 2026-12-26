// The names people in Taiwan have, for the player (who.ts) and for the neighbours (#286). Nothing is kept: the same resident of the book of households always has the
// same name, and one household shares its surname (the second one there married in and kept their own).
import {share} from "./ledger";

export type Sex = 'male' | 'female';
export type AgeBand = 'young' | 'middle' | 'old';

export const Surnames = '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周徐蘇葉莊呂江何蕭羅高潘簡朱鍾彭游詹胡施沈余趙盧梁顏柯翁魏孫戴';
/** The share of each of the first surnames, about as common as they are; the rest share what is left */
const SurnameWeights = [111, 83, 60, 53, 51, 41, 40, 32, 29, 27];
const OtherWeight = 8;
export const surnameWeight = (index: number): number => SurnameWeights[index] ?? OtherWeight;

export const GivenNames: Record<Sex, Record<AgeBand, string[]>> = {
	male: {
		young: ['冠宇', '承翰', '柏翰', '家豪', '宗翰', '彥廷', '宇軒', '柏宇', '品睿', '冠廷', '哲瑋', '子軒'],
		middle: ['志明', '俊傑', '建宏', '志偉', '文雄', '俊宏', '明哲', '國華', '信宏', '正偉', '家銘', '振宇'],
		old: ['添財', '清水', '金龍', '阿福', '春生', '進財', '水木', '榮華', '武雄', '正雄', '義明', '萬得']
	},
	female: {
		young: ['怡君', '雅婷', '詩涵', '宜庭', '郁婷', '欣妤', '佳穎', '思妤', '子晴', '品妤', '佩珊', '筱涵'],
		middle: ['淑芬', '雅惠', '美玲', '淑娟', '佩君', '麗華', '秀玲', '慧君', '靜宜', '雅雯', '欣怡', '惠雯'],
		old: ['秀英', '阿滿', '玉蘭', '寶珠', '金枝', '素貞', '月娥', '美雲', '罔腰', '秋菊', '碧霞', '招治']
	}
};

/** The bands of the faces on the people's picture (partmoor's `people`), so that name and wrinkles go together */
export const ageBand = (age: number): AgeBand => age < 0.32 ? 'young' : age < 0.7 ? 'middle' : 'old';

function surnameOf(words: string): string {
	const weights = Array.from(Surnames, (_, i) => surnameWeight(i));
	let left = share(`${words} surname`) * weights.reduce((sum, weight) => sum + weight, 0);

	return Surnames[Math.max(0, weights.findIndex(weight => (left -= weight) < 0))];
}

/** @param id the resident's id in the book of households: building, household and member */
export function nameOf(id: string, sex: Sex, age: number): string {
	const cut = id.lastIndexOf('/');
	const household = id.slice(0, cut);
	const member = Number(id.slice(cut + 1)) || 0;
	const names = GivenNames[sex][ageBand(age)];

	// counted on from one place, so that nobody at home has the name of another
	return surnameOf(member === 1 ? id : household) + names[(Math.floor(share(`${household} given`) * names.length) + member) % names.length];
}
