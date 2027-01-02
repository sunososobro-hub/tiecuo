// Finding the way in the survival story (#1148, W9): which places are on the map, and what the player knows about them. What a shop is
// really like is not asked here: it is noted once the player has seen it, or the phone has said so. Pure rules: no drawing, no roads
import {Facility, FacilityKind} from "../mapGuide";

export interface GuideNumbers {
	/** Metres around the house the places on the big map are taken from */
	reach: number;
	/** So near one sees what has become of a shop, metres */
	seenAt: number;
	/** So far beside the way one is on another one, metres, and it is looked for anew */
	offRoute: number;
	/** Roads are read so far around the straight line to where one goes, metres; the second time, when there was no way, and not again */
	around: [number, number];
	/** From the middle of the small map to its edge, metres */
	range: {walk: number; drive: number};
	/** What a metre of each kind of road counts for; the others are not driven on */
	roads: Record<string, number>;
}

/** Why it is no use going there */
export type Seen = 'empty' | 'shut' | 'dry';

export const SeenKinds: readonly Seen[] = ['empty', 'shut', 'dry'];

/** What is known against a place, by its number on the map. `fuel` stands for all filling stations: the phone says it of all */
export type Known = Record<string, Seen>;

export const AllFuel = 'fuel';

/** What kind of place it is, by what the map says; null when it is not one of those on the map */
export function facilityOf({shop, amenity}: Record<string, unknown>): FacilityKind | null {
	if (shop === 'convenience' || shop === 'supermarket') {
		return shop;
	}

	return amenity === 'fuel' || amenity === 'pharmacy' || amenity === 'hospital' || amenity === 'police' ? amenity : null;
}

export const whatIsKnown = (known: Known, {id, kind}: Pick<Facility, 'id' | 'kind'>): Seen | null => (
	known[id] ?? (kind === 'fuel' ? known[AllFuel] : undefined) ?? null
);

/** Notes what one sees there now; nothing against it takes back what was known. True when that is news */
export function noteSeen(known: Known, id: string, seen: Seen | null): boolean {
	if ((known[id] ?? null) === seen) {
		return false;
	}

	if (seen) {
		known[id] = seen;
	} else {
		delete known[id];
	}

	return true;
}

/** From a kept game: what is not understood is not known */
export const readKnown = (raw: unknown): Known => (
	typeof raw === 'object' && raw !== null ? Object.fromEntries(Object.entries(raw).filter(([, seen]) => SeenKinds.includes(seen as Seen))) as Known : {}
);

/** 估：一公里以內寫公尺，十公尺一格 */
export const roundMetres = (metres: number): {metres: number} | {kilometres: string} => (
	metres < 995 ? {metres: Math.round(metres / 10) * 10} : {kilometres: (metres / 1000).toFixed(1)}
);

export function findGuideMistakes(guide: any): string[] {
	const found: string[] = [];
	const isIn = (value: unknown, least: number, most: number): boolean => typeof value === 'number' && value >= least && value <= most;
	const number = (where: string, value: unknown, least: number, most: number): void => {
		if (!isIn(value, least, most)) {
			found.push(`outbreak.guide.${where}：${JSON.stringify(value)} 要在 ${least}～${most}`);
		}
	};

	for (const key of Object.keys(guide ?? {})) {
		if (!['reach', 'seenAt', 'offRoute', 'around', 'range', 'roads'].includes(key)) {
			found.push(`outbreak.guide：不認得「${key}」`);
		}
	}

	number('reach', guide?.reach, 500, 10000);
	number('seenAt', guide?.seenAt, 10, 200);
	number('offRoute', guide?.offRoute, 10, 200);
	number('around[0]', guide?.around?.[0], 100, 5000);
	number('around[1]', guide?.around?.[1], guide?.around?.[0] ?? 100, 8000);
	number('range.walk', guide?.range?.walk, 50, 2000);
	number('range.drive', guide?.range?.drive, 50, 4000);

	const roads = Object.entries(guide?.roads ?? {});

	if (!roads.length || !roads.every(([, cost]) => isIn(cost, 1, 20))) {
		found.push('outbreak.guide.roads：每一種路一個數字，1～20');
	}

	return found;
}
