// Who the player is (#292). Only the seed and what was picked are kept; everything else follows from them, so the
// same seed is the same person on every device and in every later visit.
// 自己寫 名字和住處：partmoor 沒有，只有這款用得到

import '../../../partmoor/random.js';
import {Counties, Town} from "./counties";
import {AgeBand, GivenNames, Sex, Surnames, surnameWeight} from "./names";

export type {AgeBand, Sex} from "./names";

export const AgeBands: AgeBand[] = ['young', 'middle', 'old'];
export const AgeLabels: Record<AgeBand, string> = {young: '青年', middle: '中年', old: '老年'};

export interface Who {
	seed: number;
	sex: Sex;
	age: AgeBand;
	/** A key of `Counties` */
	county: string;
	/** Only on the one person of the first version (#499): the colours that were rolled. They live alone, with no vehicle */
	gear?: Gear;
}

export type GearPart = 'helmet' | 'coat' | 'boots';
/** Which colour of `GearColors` each thing has */
export type Gear = Record<GearPart, number>;

export const GearParts: GearPart[] = ['helmet', 'coat', 'boots'];
export const GearLabels: Record<GearPart, string> = {helmet: '安全帽', coat: '雨衣', boots: '雨鞋'};

/** Colours as they are sold: name and sRGB */
export const GearColors: Record<GearPart, [string, string][]> = {
	helmet: [['白', '#d9d5c8'], ['黑', '#26262a'], ['紅', '#a3281f'], ['藍', '#22488f'], ['黃', '#e8b30c'], ['粉紅', '#d9808f']],
	coat: [['深藍', '#1c2748'], ['黃', '#d9a50c'], ['紅', '#8f241d'], ['軍綠', '#46512f'], ['黑', '#222226'], ['紫', '#4f356b']],
	boots: [['黃', '#e8b30c'], ['黑', '#242426'], ['白', '#d9d5c8'], ['藍', '#22488f'], ['紅', '#a3281f'], ['軍綠', '#46512f']]
};

/** The one who can be played for now (#499): always the same face, body and name; only the colours are rolled */
export function rollPlayer(random: () => number = Math.random): Who {
	const pick = (part: GearPart): number => Math.floor(random() * GearColors[part].length);

	return {seed: 499, sex: 'male', age: 'young', county: '台北市', gear: {helmet: pick('helmet'), coat: pick('coat'), boots: pick('boots')}};
}

/** Nobody is chosen (#734): the game begins with this one */
export const defaultPlayer = (): Who => rollPlayer(() => 0);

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
	random.pick(Array.from(Surnames), (_, i) => surnameWeight(i));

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

const Years: Record<AgeBand, [number, number]> = {young: [18, 29], middle: [30, 59], old: [60, 80]};

export function describeLife(who: Who): Life {
	const {seed, sex, age, county} = who;
	const random = Partmoor.createRandom(`life ${seed}`);
	const surname = pickSurname(random);
	const name = surname + random.pick(GivenNames[sex][age]);
	const years = random.int(...Years[age]);
	// its own stream: another county keeps the name and the age
	const town = random.fork(county).pick(Counties[county]);

	// the one with rolled colours has nobody at home and no vehicle: background is hidden for now (#499)
	const alone = Boolean(who.gear);

	return {name, years, town, family: alone ? [] : makeFamily(who, surname, years), transport: alone ? 'none' : pickTransport(seed)};
}

/** null when the data is not a person, so that a damaged game keeps the old look */
export function readWho(value: any): Who | null {
	const {seed, sex, age, county, gear} = value ?? {};
	const dressed = GearParts.every(part => GearColors[part][gear?.[part]] !== undefined);

	return Number.isInteger(seed) && seed >= 0 && (sex === 'male' || sex === 'female') &&
		AgeBands.includes(age) && Object.prototype.hasOwnProperty.call(Counties, county) ?
			{seed, sex, age, county, ...(dressed ? {gear: {helmet: gear.helmet, coat: gear.coat, boots: gear.boots}} : {})} : null;
}
