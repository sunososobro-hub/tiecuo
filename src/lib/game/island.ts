// The whole of 綠島 while playing the first of the dead (#768): 2000 living in cells of 250 m. Far from the player they are only
// numbers, and the dead spread among them by themselves; near the player `infection.ts` has some of them in person.
// `island.json` comes from the map tiles (houses, roads, coast, 2026-12-29). Pure numbers: no drawing
// 自己寫 island spread：partmoor 沒有以格子計的感染擴散；分布是這張地圖的
import * as data from "./island.json";

/** How many are to be infected (#817) */
const Goal = 2000;

/** The same spread of people over the cells with `total` in all: whole numbers, the largest remainders rounded up */
export function scaleTo(counts: number[], total: number): number[] {
	const all = counts.reduce((a, b) => a + b, 0);
	const exact = counts.map(n => n * total / all);
	const whole = exact.map(Math.floor);
	const left = total - whole.reduce((a, b) => a + b, 0);
	exact.map((n, i) => [n - whole[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
		.slice(0, left).forEach(([, i]) => whole[i]++);

	return whole;
}

const measured = data as unknown as {
	south: number; north: number; west: number; east: number;
	/** Metres */
	cell: number; cols: number; rows: number;
	/** Column, row (from the north), people */
	cells: number[][];
	/** Rows of squares from the north: ' ' sea, '.' land, '#' road */
	land: string[];
};

const scaled = scaleTo(measured.cells.map(([, , n]) => n), Goal);
export const Island = {...measured, cells: measured.cells.map(([c, r], i) => [c, r, scaled[i]])};

/** 估, per second unless said otherwise */
export const Spread = {
	/** One of the dead among many of the living bites so often */
	bite: 0.15,
	/** A dead one with nobody left for it moves on to the next cell so often */
	move: 0.016,
	/** While the first of the dead keeps finding people, its cry drives the others all over the island: so many times as fast */
	driven: 2,
	/** One find drives them for so long */
	cry: 60,
	/** Among the living some stray all the same */
	stray: 0.0003
};

export interface IslandState {
	live: number[];
	dead: number[];
	/** Parts of a bite, and of a dead one on the way */
	biting: number[];
	moving: number[];
	/** Seconds of play */
	time: number;
}

export const People: number = Island.cells.reduce((sum, [, , n]) => sum + n, 0);

const MetresPerDegree = 111320;
const east = MetresPerDegree * Math.cos((Island.south + Island.north) / 2 * Math.PI / 180);
const places = new Map<number, number>(Island.cells.map(([c, r], i) => [r * Island.cols + c, i]));

/** The middle of a cell */
export const getCentre = (i: number): {lat: number; lon: number} => ({
	lat: Island.north - (Island.cells[i][1] + 0.5) * Island.cell / MetresPerDegree,
	lon: Island.west + (Island.cells[i][0] + 0.5) * Island.cell / east
});

/** Metres between the middles of two cells */
const apart = (a: number, b: number): number =>
	Math.hypot(Island.cells[a][0] - Island.cells[b][0], Island.cells[a][1] - Island.cells[b][1]) * Island.cell;

/** The cell at a place, or -1 out at sea */
export function findCell(lat: number, lon: number): number {
	const c = Math.floor((lon - Island.west) * east / Island.cell);
	const r = Math.floor((Island.north - lat) * MetresPerDegree / Island.cell);

	return c >= 0 && r >= 0 && c < Island.cols && r < Island.rows ? places.get(r * Island.cols + c) ?? -1 : -1;
}

/** Who can be walked to from each cell: those touching it, and a way over to each island of cells */
export const Neighbours: number[][] = ((): number[][] => {
	const next = Island.cells.map(([c, r]) => {
		const found: number[] = [];

		for (let dr = -1; dr <= 1; dr++) {
			for (let dc = -1; dc <= 1; dc++) {
				const i = places.get((r + dr) * Island.cols + c + dc);

				if ((dc || dr) && i !== undefined && c + dc >= 0 && c + dc < Island.cols) {
					found.push(i);
				}
			}
		}

		return found;
	});

	const reached = new Set<number>([0]);
	const walk = (from: number): void => {
		const open = [from];

		while (open.length) {
			for (const i of next[open.pop()]) {
				if (!reached.has(i)) {
					reached.add(i);
					open.push(i);
				}
			}
		}
	};
	walk(0);

	while (reached.size < next.length) {
		let best: [number, number] = null;

		for (const a of reached) {
			for (let b = 0; b < next.length; b++) {
				if (!reached.has(b) && (!best || apart(a, b) < apart(best[0], best[1]))) {
					best = [a, b];
				}
			}
		}

		const [a, b] = best;
		next[a].push(b);
		next[b].push(a);
		reached.add(b);
		walk(b);
	}

	return next;
})();

export const createIsland = (): IslandState => ({
	live: Island.cells.map(([, , n]) => n),
	dead: Island.cells.map(() => 0),
	biting: Island.cells.map(() => 0),
	moving: Island.cells.map(() => 0),
	time: 0
});

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
export const countLive = (island: {live: number[]}): number => sum(island.live);
export const countDead = (island: {dead: number[]}): number => sum(island.dead);

/** For each cell the neighbour on the shortest way to somebody alive, or -1 */
function findWays(live: number[]): number[] {
	const way = live.map(() => -1);
	const open = live.map((n, i) => n > 0 ? i : -1).filter(i => i >= 0);
	const seen = new Set(open);

	for (let head = 0; head < open.length; head++) {
		const from = open[head];

		for (const i of Neighbours[from]) {
			if (!seen.has(i)) {
				seen.add(i);
				way[i] = from;
				open.push(i);
			}
		}
	}

	return way;
}

/**
 * One second or less of what goes on where nobody looks. `near`: the dead that are there in person, by cell; they spread
 * the illness to those of their cell who are only numbers. `isDriven`: the player has lately found somebody. `spare`: how many
 * of the living the dead may still take by themselves (`help.ts`)
 */
export function stepIsland(
	island: IslandState, seconds: number, near: Map<number, number> = new Map(), isDriven: boolean = false, spare: number = Infinity
): void {
	const drive = isDriven ? Spread.driven : 1;
	const {live, dead, biting, moving} = island;
	island.time += seconds;

	for (let i = 0; i < live.length; i++) {
		const biters = dead[i] + (near.get(i) ?? 0);

		if (live[i] > 0 && biters > 0) {
			biting[i] += Spread.bite * drive * biters * live[i] / (live[i] + biters) * seconds;
			const whole = Math.floor(biting[i]);
			// what is left for the player is not bitten later either (#878)
			const bitten = Math.min(live[i], whole, spare);
			spare -= bitten;
			biting[i] -= whole;
			live[i] -= bitten;
			dead[i] += bitten;
		}
	}

	const way = findWays(live);
	const arriving = dead.map(() => 0);

	for (let i = 0; i < dead.length; i++) {
		if (dead[i] === 0) {
			continue;
		}

		moving[i] += dead[i] * (live[i] > 0 ? Spread.stray : Spread.move) * drive * seconds;
		let going = Math.min(dead[i], Math.floor(moving[i]));
		moving[i] -= going;
		dead[i] -= going;

		// the few go the straight way, a crowd fans out as well
		for (let k = 0; going > 0; k++) {
			const straight = way[i] >= 0 && k % 2 === 0;
			const to = straight ? way[i] : Neighbours[i][(k + Math.floor(island.time)) % Neighbours[i].length];
			const group = Math.ceil(going / 2);
			arriving[to] += group;
			going -= group;
		}
	}

	for (let i = 0; i < dead.length; i++) {
		dead[i] += arriving[i];
	}
}

/** What is kept in the browser: a game may be left and taken up again */
export interface SavedHunt {
	version: 1;
	live: number[];
	dead: number[];
	time: number;
	/** Played with other than the usual help of the others (#878): off the list */
	custom?: boolean;
	/** Bitten before the others' help was measured by the player's own count (#878); not in games kept from before */
	before?: number;
	/** The player's own count (#868); not in games kept before it */
	mine?: number;
	/** Where the player stood */
	lat: number;
	lon: number;
}

export const HuntKey = 'tiecuo-infect';
export const BestKey = 'tiecuo-infect-best';

/** Null for nothing, or for something this version cannot read */
export function readHunt(text: string | null): SavedHunt | null {
	try {
		const saved: SavedHunt = JSON.parse(text);
		const isCount = (values: number[]): boolean => Array.isArray(values) && values.length === Island.cells.length &&
			values.every(n => Number.isInteger(n) && n >= 0);

		return saved?.version === 1 && isCount(saved.live) && isCount(saved.dead) && Number.isFinite(saved.time) &&
			(saved.mine === undefined || Number.isInteger(saved.mine) && saved.mine >= 0) &&
			findCell(saved.lat, saved.lon) >= 0 && countLive(saved) > 0 ? saved : null;
	} catch (e) {
		return null;
	}
}

/** A game kept from when there were more people (#817) is made smaller, the share of the dead the same */
export function restoreIsland(saved: SavedHunt): IslandState {
	let {live, dead} = saved;

	if (countLive(saved) + countDead(saved) > People) {
		const all = scaleTo([...live, ...dead], People);
		live = all.slice(0, live.length);
		dead = all.slice(live.length);
	}

	return {...createIsland(), live: [...live], dead: [...dead], time: saved.time};
}

/** The new best time, seconds, when this one is faster */
export function keepBest(before: string | null, seconds: number): {best: number; isNew: boolean} {
	const old = Number(before);
	const isNew = !(old > 0) || seconds < old;

	return {best: isNew ? seconds : old, isNew};
}
