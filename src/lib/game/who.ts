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
	/** Who lives with them; nobody means they live alone */
	family: Relative[];
	transport: Transport;
}

export interface Relative {
	/** What the player calls them */
	relation: string;
	name: string;
	sex: Sex;
	age: AgeBand;
	years: number;
	/** For their looks */
	seed: number;
}

export type Transport = 'none' | 'scooter' | 'car';
export const TransportLabels: Record<Transport, string> = {none: '沒有車', scooter: '機車', car: '汽車'};

/** 估：有家人同住的、沒有車的、騎機車的（剩下開車） */
const WithFamily = 0.7;
const NoVehicle = 0.2;
const OnScooter = 0.55;
/** 估：最多幾個家人。小孩還沒有模型，家人只有大人 */
const MostRelatives = 3;

const pickSurname = (random: ReturnType<typeof Partmoor.createRandom>): string =>
	random.pick(Array.from(Surnames), (_, i) => SurnameWeights[i] ?? 8);

const bandOf = (years: number): AgeBand => AgeBands.find(band => years <= Years[band][1]) ?? 'old';

function makeFamily({seed, sex}: Who, surname: string, years: number): Relative[] {
	const random = Partmoor.createRandom(`family ${seed}`);

	if (random() >= WithFamily) {
		return [];
	}

	const family: Relative[] = [];
	const add = (relation: string, itsSex: Sex, itsYears: number, itsSurname: string): void => {
		if (family.length < MostRelatives) {
			const age = bandOf(itsYears);
			family.push({
				relation, sex: itsSex, age, years: itsYears, seed: random.int(0, 2 ** 30),
				name: (itsSurname ?? pickSurname(random)) + random.pick(GivenNames[itsSex][age])
			});
		}
	};
	// a woman's husband gives her children their name
	const childSurname = sex === 'male' ? surname : pickSurname(random);
	const spouse = (): void => {
		const other: Sex = sex === 'male' ? 'female' : 'male';
		add(sex === 'male' ? '太太' : '先生', other, Math.max(22, Math.min(80, years + random.int(-4, 4))), sex === 'female' ? childSurname : null);
	};
	const married = random() < (years < 25 ? 0 : years < 30 ? 0.25 : 0.7);

	if (married) {
		spouse();
	}

	// parents: of the young mostly, of the middle aged when still alive
	if (years < 60 && !(married && years < 30) && random() < (years < 30 ? 0.85 : 0.4)) {
		const father = years + random.int(22, 32);

		if (father <= 85) {
			const both = random() < 0.75;

			if (both || random() < 0.4) {
				add('爸爸', 'male', father, surname);
			}

			if (both || family.every(one => one.relation !== '爸爸')) {
				add('媽媽', 'female', father - random.int(0, 4), null);
			}
		}
	}

	// grown-up children, who carry their father's name
	if (years >= 42 && random() < 0.75) {
		for (let i = random.int(1, 2); i > 0; i--) {
			const child: Sex = random() < 0.5 ? 'male' : 'female';
			const childYears = Math.max(18, years - random.int(24, 32));
			add(child === 'male' ? '兒子' : '女兒', child, childYears, childSurname);
		}
	}

	// a brother or a sister still at home
	if (years < 30 && !married && random() < 0.45) {
		const other: Sex = random() < 0.5 ? 'male' : 'female';
		const theirs = Math.max(18, years + random.int(-5, 5));
		const older = theirs > years;
		add(other === 'male' ? (older ? '哥哥' : '弟弟') : (older ? '姊姊' : '妹妹'), other, theirs, surname);
	}

	// those who have somebody at home are never left with an empty list
	if (family.length === 0) {
		if (years >= 25) {
			spouse();
		} else {
			add('媽媽', 'female', years + random.int(22, 30), null);
		}
	}

	return family;
}

function pickTransport(seed: number): Transport {
	const share = Partmoor.createRandom(`transport ${seed}`)();

	return share < NoVehicle ? 'none' : share < NoVehicle + OnScooter ? 'scooter' : 'car';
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

export function describeLife(who: Who): Life {
	const {seed, sex, age, county} = who;
	const random = Partmoor.createRandom(`life ${seed}`);
	const surname = pickSurname(random);
	const name = surname + random.pick(GivenNames[sex][age]);
	const years = random.int(...Years[age]);
	// its own stream: another county keeps the name and the age
	const town = random.fork(county).pick(Counties[county]);

	return {name, years, town, family: makeFamily(who, surname, years), transport: pickTransport(seed)};
}

/** null when the data is not a person, so that a damaged game keeps the old look */
export function readWho(value: any): Who | null {
	const {seed, sex, age, county} = value ?? {};

	return Number.isInteger(seed) && seed >= 0 && (sex === 'male' || sex === 'female') &&
		AgeBands.includes(age) && Object.prototype.hasOwnProperty.call(Counties, county) ? {seed, sex, age, county} : null;
}
