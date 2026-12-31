import {TempleConfig} from "~/lib/scenery/temple";

// What is done at the temple of the island (#1033), without the page. No money, no score, and nothing is lost by leaving

export type Deity = 'puxian' | 'guanyin' | 'dizang' | 'wenshu';
export type Jiao = 'sheng' | 'xiao' | 'yin';

export const JiaoWords: Record<Jiao, string> = {
	sheng: '聖筊（一平一凸）',
	xiao: '笑筊（兩面皆平）',
	yin: '陰筊（兩面皆凸）'
};

/** Whose kneeling cushion is near a place of the temple's own meters, or null. Any of the four, in any order */
export function getNearDeity(x: number, z: number): {deity: Deity; x: number; z: number} | null {
	let found: {deity: Deity; x: number; z: number} = null;
	let least = TempleConfig.worship.near;

	for (const {at, deity} of TempleConfig.place) {
		const distance = deity ? Math.hypot(at[0] - x, at[2] - z) : Infinity;

		if (distance <= least) {
			least = distance;
			const row = TempleConfig.place.filter(one => one.deity === deity);

			// the middle one of the three, straight before the statue
			found = {deity: deity as Deity, x: row.reduce((sum, one) => sum + one.at[0], 0) / row.length, z: at[2]};
		}
	}

	return found;
}

/** Two blocks, each lands flat side up or round side up */
export function throwJiao(random: () => number): {result: Jiao; flatUp: [boolean, boolean]} {
	const first = random() < 0.5;
	const second = random() < 0.5;

	return {result: first !== second ? 'sheng' : first ? 'xiao' : 'yin', flatUp: [first, second]};
}

/** A number from 1 to `count` */
export const drawLot = (random: () => number, count: number): number => 1 + Math.min(count - 1, Math.floor(random() * count));

/** What to add to `from` to look towards `to`, the short way round, radians */
export function getTurn(from: number, to: number): number {
	const turn = (to - from) % (Math.PI * 2);

	return turn > Math.PI ? turn - Math.PI * 2 : turn < -Math.PI ? turn + Math.PI * 2 : turn;
}
