// Who the player is (#292). Only the seed and what was picked are kept; everything else follows from them, so the
// same seed is the same person on every device and in every later visit.
// 自己寫 名字和住處：partmoor 沒有，只有這款用得到

import '../../../partmoor/random.js';
import {Counties, Town} from "./counties";

export const AgeBands = ['young', 'middle', 'old'] as const;
export type AgeBand = typeof AgeBands[number];
export const AgeLabels: Record<AgeBand, string> = {young: '青年', middle: '中年', old: '老年'};
export type Sex = 'male' | 'female';

export interface Who {
	seed: number;
	sex: Sex;
	age: AgeBand;
	/** A key of `Counties` */
	county: string;
}

export interface Life {
	name: string;
	years: number;
	/** The town they live in, in their county */
	town: Town;
}

const Surnames = '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周徐蘇葉莊呂江何蕭羅高潘簡朱鍾彭游詹胡施沈余趙盧梁顏柯翁魏孫戴';
/** The share of each of the first surnames, about as common as they are; the rest share what is left */
const SurnameWeights = [111, 83, 60, 53, 51, 41, 40, 32, 29, 27];
const GivenNames: Record<Sex, Record<AgeBand, string[]>> = {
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
const Years: Record<AgeBand, [number, number]> = {young: [18, 29], middle: [30, 59], old: [60, 80]};

export function describeLife({seed, sex, age, county}: Who): Life {
	const random = Partmoor.createRandom(`life ${seed}`);
	const surname = random.pick(Array.from(Surnames), (_, i) => SurnameWeights[i] ?? 8);
	const name = surname + random.pick(GivenNames[sex][age]);
	const years = random.int(...Years[age]);
	// its own stream: another county keeps the name and the age
	const town = random.fork(county).pick(Counties[county]);

	return {name, years, town};
}

/** null when the data is not a person, so that a damaged game keeps the old look */
export function readWho(value: any): Who | null {
	const {seed, sex, age, county} = value ?? {};

	return Number.isInteger(seed) && seed >= 0 && (sex === 'male' || sex === 'female') &&
		AgeBands.includes(age) && Object.prototype.hasOwnProperty.call(Counties, county) ? {seed, sex, age, county} : null;
}
