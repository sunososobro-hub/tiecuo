// Out of a tight spot (#810): when the thumb pushes and nothing moves, one may be set on the nearest free place that
// can be reached without going through a wall. Numbers only; `scale` is map units per metre
// 自己寫 unstuck：partmoor 沒有卡住脫困的零件；之後別款要用再搬過去

/** Pushing this long, seconds, without getting this far, metres, is being stuck */
const StuckAfter = 4;
const Progress = 0.5;
/** So long the thumb may be off and it still counts as one try */
const LetGo = 1;
/** Seconds before it is offered again */
export const Cooldown = 20;

export interface Stuck {
	x: number;
	z: number;
	/** Seconds of pushing near x, z */
	pushed: number;
	idle: number;
	wait: number;
}

export const createStuck = (): Stuck => ({x: 0, z: 0, pushed: 0, idle: 0, wait: 0});

/** Each frame on foot. True while the way out is to be offered */
export function stepStuck(stuck: Stuck, x: number, z: number, isPushing: boolean, seconds: number, scale: number): boolean {
	stuck.wait = Math.max(0, stuck.wait - seconds);
	stuck.idle = isPushing ? 0 : stuck.idle + seconds;

	// once offered it stays until one gets away
	if (Math.hypot(x - stuck.x, z - stuck.z) > Progress * scale || stuck.idle > LetGo && stuck.pushed < StuckAfter) {
		Object.assign(stuck, {x, z, pushed: 0});
	} else if (isPushing) {
		stuck.pushed += seconds;
	}

	return stuck.wait === 0 && stuck.pushed >= StuckAfter;
}

export interface Place {
	x: number;
	z: number;
}

export interface Ground {
	/** No wall and no shut door between the two, at the height of the waist */
	isClear(from: Place, to: Place): boolean;
	/** A body stands here without being pushed aside */
	isFree(x: number, z: number): boolean;
}

/** Metres: the grid that is searched, how far, how far one is set at least, and the room wanted around the place */
const Cell = 0.25;
const Reach = 6;
const Least = 1;
const Room = 0.3;

/**
 * The free place to be set on, or null. It is looked for step by step from where one is, so never behind a wall.
 * @param toward of all such places the one nearest to this, else the nearest to oneself
 */
export function findWayOut(from: Place, ground: Ground, scale: number, toward: Place | null = null): Place | null {
	const cell = Cell * scale;
	const far = Math.round(Reach / Cell);
	const seen = new Set<string>(['0,0']);
	const queue: [number, number][] = [[0, 0]];
	const at = (i: number, k: number): Place => ({x: from.x + i * cell, z: from.z + k * cell});
	let best: Place = null;

	for (let next = 0; next < queue.length; next++) {
		const [i, k] = queue[next];
		const here = at(i, k);

		if (Math.hypot(i, k) * Cell >= Least && ground.isFree(here.x, here.z) &&
			[[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => ground.isFree(here.x + a * Room * scale, here.z + b * Room * scale))) {
			if (!toward) {
				return here;
			}

			if (!best || Math.hypot(here.x - toward.x, here.z - toward.z) < Math.hypot(best.x - toward.x, best.z - toward.z)) {
				best = here;
			}
		}

		for (const [a, b] of [[i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1]]) {
			const key = `${a},${b}`;

			if (!seen.has(key) && Math.abs(a) <= far && Math.abs(b) <= far && ground.isClear(here, at(a, b))) {
				seen.add(key);
				queue.push([a, b]);
			}
		}
	}

	return best;
}
