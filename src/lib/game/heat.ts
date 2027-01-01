// Where the living still are, for the big map, the small one and the arrow while playing the first of the dead (#811): while there
// are many, only roughly where and how many; the fewer are left the surer it gets, so that the last ones are found. Also where the
// others of the dead have just cried. Pure numbers: no drawing. Every number is 估
// 自己寫 heat：partmoor 沒有人群熱區和「剩越少越準」的零件；只有這個模式用
import MathUtils from "../math/MathUtils";
import {findNearest, Human} from "./infection";
import {getCentre, Island} from "./island";

export const Heat = {
	/** Cells to the side of one number on the big map: a kilometre */
	block: 4,
	/** Two numbers closer than this, across and down, in cells, would lie over one another: they are made one */
	apart: [3, 1.5],
	/** With so many of the living left: the arrow to the nearest and the rings on the map; its metres; those who hide near by too */
	few: 50,
	fewer: 25,
	last: 10,
	/** Seconds a cry lights the map */
	cry: 2
};

interface Point {
	x: number;
	z: number;
}

/** How sure one is of where they are: 0 only roughly, 3 for the last ones */
export type Sureness = 0 | 1 | 2 | 3;

export const sureness = (living: number): Sureness => (
	living > Heat.few ? 0 : living > Heat.fewer ? 1 : living > Heat.last ? 2 : 3
);

/** One number of the big map */
export interface Zone {
	/** Where most of them are, in cells from the west and the north */
	c: number;
	r: number;
	people: number;
}

/** The living of each square kilometre or so, most first; those of a few on the edge of it go with the more beside them */
export function zones(live: readonly number[]): Zone[] {
	const found = new Map<string, Zone>();

	live.forEach((people, i) => {
		if (people === 0) {
			return;
		}

		const [c, r] = Island.cells[i];
		const key = `${Math.floor(c / Heat.block)}/${Math.floor(r / Heat.block)}`;
		const zone = found.get(key) ?? {c: 0, r: 0, people: 0};
		const all = zone.people + people;
		found.set(key, {
			c: (zone.c * zone.people + (c + 0.5) * people) / all, r: (zone.r * zone.people + (r + 0.5) * people) / all, people: all
		});
	});

	const most = (a: Zone, b: Zone): number => b.people - a.people;
	const kept: Zone[] = [];

	for (const zone of Array.from(found.values()).sort(most)) {
		const beside = kept.find(({c, r}) => Math.abs(c - zone.c) < Heat.apart[0] && Math.abs(r - zone.r) < Heat.apart[1]);

		if (beside) {
			beside.people += zone.people;
		} else {
			kept.push(zone);
		}
	}

	return kept.sort(most);
}

/** So many, more or less; 0 for too few to say */
export const about = (people: number): number => {
	const step = people < 100 ? 10 : 50;

	return people < 10 ? 0 : Math.round(people / step) * step;
};

/** Where the nearest of them is, and whether that is somebody one could walk up to or only the middle of a cell */
export interface Lead extends Point {
	isPerson: boolean;
}

const middles: Point[] = Island.cells.map((_, i) => {
	const {lat, lon} = getCentre(i);
	const {x, y} = MathUtils.degrees2meters(lat, lon);

	return {x, z: y};
});

/** In person, else `chosen` (after a jump to somebody, #849: that one, not whoever is nearest by the numbers), else the nearest cell with any */
export function findLead(humans: Human[], live: readonly number[], from: Point, chosen: Point | null = null): Lead | null {
	const person = findNearest({humans}, from);

	if (person || chosen) {
		const {x, z} = person ?? chosen;

		return {x, z, isPerson: Boolean(person)};
	}

	const far = (i: number): number => Math.hypot(middles[i].x - from.x, middles[i].z - from.z);
	const best = live.reduce((found, people, i) => people > 0 && (found < 0 || far(i) < far(found)) ? i : found, -1);

	return best < 0 ? null : {...middles[best], isPerson: false};
}

/** The words beside the arrow: none while it only points; then to a hundred metres; for the last ones to ten, once it is somebody */
export function farWords(metres: number, sure: Sureness, isPerson: boolean): string {
	if (sure < 2) {
		return '';
	}

	const step = sure === 3 && isPerson ? 10 : 100;

	return metres < step ? `${step} 公尺內` : `約 ${(Math.round(metres / step) * step).toLocaleString('en-US')} 公尺`;
}

/** The cries of the others who found somebody, by the clock of the island: by cell, and those near by where they are */
export class Cries {
	private readonly cells: Map<number, number> = new Map();
	private near: {x: number; z: number; at: number}[] = [];

	/** What a step of the island took from each cell was bitten there */
	public watch(before: readonly number[], after: readonly number[], now: number): void {
		after.forEach((people, i) => people < before[i] && this.cells.set(i, now));
	}

	public add({x, z}: Point, cell: number, now: number): void {
		this.near = [...this.near.filter(one => now - one.at < Heat.cry), {x, z, at: now}];

		if (cell >= 0) {
			this.cells.set(cell, now);
		}
	}

	/** 1 just now to 0 gone, by cell */
	public byCell(now: number): Map<number, number> {
		this.cells.forEach((at, i) => now - at >= Heat.cry && this.cells.delete(i));

		return new Map(Array.from(this.cells, ([i, at]) => [i, 1 - (now - at) / Heat.cry]));
	}

	/** Those one could hear, with how fresh they are */
	public inPerson(now: number): (Point & {fresh: number})[] {
		return this.near.filter(one => now - one.at < Heat.cry).map(({x, z, at}) => ({x, z, fresh: 1 - (now - at) / Heat.cry}));
	}
}
